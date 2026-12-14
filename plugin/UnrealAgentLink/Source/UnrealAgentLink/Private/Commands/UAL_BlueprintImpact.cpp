#include "UAL_ActorCommands.h"
#include "UAL_CommandUtils.h"

#include "Editor.h"
#include "Engine/BlueprintGeneratedClass.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/Actor.h"
#include "UObject/UnrealType.h"

namespace UALBlueprintImpact
{
	static constexpr int32 MaxFields = 24;

	// ExportText_InContainer is a delta export and elides false and zero. A
	// snapshot must distinguish those values from an actual empty string.
	static FString ReadValue(const FProperty* Field, UObject* Object)
	{
		FString Value;
#if ENGINE_MAJOR_VERSION > 5 || (ENGINE_MAJOR_VERSION == 5 && ENGINE_MINOR_VERSION >= 1)
		Field->ExportTextItem_Direct(Value, Field->ContainerPtrToValuePtr<void>(Object), nullptr, Object, PPF_None);
#else
		Field->ExportTextItem(Value, Field->ContainerPtrToValuePtr<void>(Object), nullptr, Object, PPF_None);
#endif
		return Value;
	}

	// No object traversal, transient state, arrays or masked fields. In discovery
	// mode omit engine plumbing but include gameplay properties from native bases.
	static bool CanRead(const FProperty* Field, bool bDiscover)
	{
		if (!Field || Field->ArrayDim != 1 || !Field->HasAnyPropertyFlags(CPF_Edit)
			|| Field->HasAnyPropertyFlags(CPF_Transient | CPF_Deprecated | CPF_EditorOnly | CPF_Config)
			|| Field->HasMetaData(TEXT("PasswordField"))) { return false; }
		if (bDiscover && Field->GetOwnerClass()->GetOutermost()->GetName() == TEXT("/Script/Engine")) { return false; }
		return Field->IsA<FBoolProperty>() || Field->IsA<FNumericProperty>() || Field->IsA<FEnumProperty>()
			|| Field->IsA<FStrProperty>() || Field->IsA<FNameProperty>() || Field->IsA<FTextProperty>();
	}

	static TSharedPtr<FJsonObject> Inspect(AActor* Actor, const TArray<FString>& Requested)
	{
		UClass* Class = Actor->GetClass();
		UObject* Defaults = Class->GetDefaultObject(false);
		auto Row = MakeShared<FJsonObject>();
		Row->SetStringField(TEXT("name"), UAL_CommandUtils::GetActorFriendlyName(Actor));
		Row->SetStringField(TEXT("path"), Actor->GetPathName());
		Row->SetStringField(TEXT("blueprint_path"), Class->GetOutermost()->GetName());
		TArray<FString> Fields = Requested;
		bool bTruncated = false;
		if (Fields.Num() == 0)
		{
			for (TFieldIterator<FProperty> It(Class); It; ++It)
			{
				if (!CanRead(*It, true)) { continue; }
				if (Fields.Num() >= MaxFields) { bTruncated = true; break; }
				Fields.Add(It->GetName());
			}
		}
		TArray<TSharedPtr<FJsonValue>> Values, Unavailable;
		for (const FString& Name : Fields)
		{
			const FProperty* Field = FindFProperty<FProperty>(Class, *Name);
			if (!Defaults || !CanRead(Field, false))
			{
				Unavailable.Add(MakeShared<FJsonValueString>(Name));
				continue;
			}
			const FString DefaultValue = ReadValue(Field, Defaults);
			const FString Actual = ReadValue(Field, Actor);
			if (Actual.Len() > 512 || DefaultValue.Len() > 512)
			{
				Unavailable.Add(MakeShared<FJsonValueString>(Name));
				continue;
			}
			auto Entry = MakeShared<FJsonObject>();
			Entry->SetStringField(TEXT("name"), Field->GetName());
			Entry->SetStringField(TEXT("type"), Field->GetCPPType());
			Entry->SetStringField(TEXT("default"), DefaultValue);
			Entry->SetStringField(TEXT("actual"), Actual);
			Entry->SetBoolField(TEXT("different"), !Field->Identical_InContainer(Actor, Defaults));
			Values.Add(MakeShared<FJsonValueObject>(Entry));
		}
		Row->SetArrayField(TEXT("values"), Values);
		Row->SetArrayField(TEXT("unavailable"), Unavailable);
		Row->SetBoolField(TEXT("properties_truncated"), bTruncated);
		return Row;
	}
}

// Read from the editor world even during PIE. Never load cells or run construction scripts.
void FUAL_ActorCommands::Handle_BlueprintImpact(const TSharedPtr<FJsonObject>& Payload, const FString RequestId)
{
	UWorld* World = GEditor ? GEditor->GetEditorWorldContext().World() : nullptr;
	if (!World || !Payload.IsValid())
	{
		UAL_CommandUtils::SendError(RequestId, 400, TEXT("Editor world or payload unavailable"));
		return;
	}
	FString Package;
	int32 Limit = 25, Offset = 0;
	TArray<FString> Requested;
	if ((Payload->HasField(TEXT("blueprint_path")) && (!Payload->TryGetStringField(TEXT("blueprint_path"), Package) || !Package.StartsWith(TEXT("/"))))
		|| (Payload->HasField(TEXT("properties")) && (!Payload->TryGetStringArrayField(TEXT("properties"), Requested) || Requested.Num() == 0))
		|| (Payload->HasField(TEXT("limit")) && !Payload->TryGetNumberField(TEXT("limit"), Limit))
		|| (Payload->HasField(TEXT("offset")) && !Payload->TryGetNumberField(TEXT("offset"), Offset))
		|| Requested.ContainsByPredicate([](const FString& Name) { return Name.IsEmpty() || Name.Len() > 256; })
		|| Requested.Num() > UALBlueprintImpact::MaxFields || Limit < 1 || Limit > 100 || Offset < 0)
	{
		UAL_CommandUtils::SendError(RequestId, 400, TEXT("Invalid blueprint impact query"));
		return;
	}
	TArray<AActor*> Actors;
	for (TActorIterator<AActor> It(World); It; ++It)
	{
		AActor* Actor = *It;
		if (!IsValid(Actor) || Actor->HasAnyFlags(RF_Transient) || !Cast<UBlueprintGeneratedClass>(Actor->GetClass())) { continue; }
		if (!Package.IsEmpty() && !Actor->GetClass()->GetOutermost()->GetName().Equals(Package, ESearchCase::IgnoreCase)) { continue; }
		Actors.Add(Actor);
	}
	Actors.Sort([](const AActor& A, const AActor& B) { return A.GetPathName() < B.GetPathName(); });
	TArray<TSharedPtr<FJsonValue>> Rows;
	for (int32 Index = Offset; Index < Actors.Num() && Rows.Num() < Limit; ++Index)
	{
		Rows.Add(MakeShared<FJsonValueObject>(UALBlueprintImpact::Inspect(Actors[Index], Requested)));
	}
	auto Data = MakeShared<FJsonObject>();
	Data->SetStringField(TEXT("map"), World->GetOutermost()->GetName());
	Data->SetNumberField(TEXT("total"), Actors.Num());
	Data->SetNumberField(TEXT("offset"), Offset);
	Data->SetArrayField(TEXT("instances"), Rows);
	UAL_CommandUtils::SendResponse(RequestId, 200, Data);
}
