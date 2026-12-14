#include "BenchDoor.h"
#include "Components/InputComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/TextBlock.h"
#include "Components/WidgetComponent.h"
#include "Engine/StaticMesh.h"
#include "EngineUtils.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/PlayerController.h"
#include "InputKeyEventArgs.h"
#include "UObject/ConstructorHelpers.h"

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, DoorBench, "DoorBench");

ABenchDoor::ABenchDoor()
{
    PrimaryActorTick.bCanEverTick = true;
    SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Hinge")));
    Panel = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Panel"));
    Panel->SetupAttachment(RootComponent);
    static ConstructorHelpers::FObjectFinder<UStaticMesh> Cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
    Panel->SetStaticMesh(Cube.Object);
    Panel->SetRelativeLocation(FVector(0, 55, 110));
    Panel->SetRelativeScale3D(FVector(0.1, 1.1, 2.2));

    Hint = CreateDefaultSubobject<UWidgetComponent>(TEXT("Hint"));
    Hint->SetupAttachment(RootComponent);
    Hint->SetRelativeLocation(FVector(0, 55, 240));
    Hint->SetWidgetSpace(EWidgetSpace::Screen);
    Hint->SetDrawAtDesiredSize(true);
    Hint->SetVisibility(false);
}

void ABenchDoor::BeginPlay()
{
    Super::BeginPlay();
    Label = NewObject<UTextBlock>(this);
    Label->SetText(FText::FromString(Prompt));
    Hint->SetSlateWidget(Label->TakeWidget());
    EnableInput(GetWorld()->GetFirstPlayerController());
    if (InputComponent)
    {
        InputComponent->BindKey(EKeys::E, IE_Pressed, this, &ABenchDoor::Interact).bConsumeInput = false;
    }
}

float ABenchDoor::DistanceToPawn() const
{
    const APawn* Pawn = GetWorld()->GetFirstPlayerController()->GetPawn();
    return Pawn ? FVector::Dist2D(GetActorLocation(), Pawn->GetActorLocation()) : MAX_flt;
}

void ABenchDoor::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    Hint->SetVisibility(!bLocked && DistanceToPawn() <= UseDistance);
}

void ABenchDoor::Interact()
{
    ++KeyCount;
    if (!bLocked && DistanceToPawn() <= UseDistance)
    {
        Panel->SetRelativeRotation(FRotator(0, OpenAngle, 0));
    }
}

ABenchProbe::ABenchProbe()
{
    PrimaryActorTick.bCanEverTick = true;
    PrimaryActorTick.TickGroup = TG_PostUpdateWork;
}

void ABenchProbe::BeginPlay()
{
    Super::BeginPlay();
    if (!FParse::Param(FCommandLine::Get(), TEXT("DoorBenchProbe")))
    {
        SetActorTickEnabled(false);
        return;
    }
    for (TActorIterator<ABenchDoor> It(GetWorld()); It; ++It) Doors.Add(*It);
    Doors.Sort([](const ABenchDoor& A, const ABenchDoor& B)
    {
        return A.DoorNumber < B.DoorNumber;
    });
    UE_LOG(LogTemp, Display, TEXT("DB_BEGIN %d %s"), Doors.Num(),
        GetWorld()->WorldType == EWorldType::PIE ? TEXT("PIE") : TEXT("Game"));
}

void ABenchProbe::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    APlayerController* PC = GetWorld()->GetFirstPlayerController();
    if (!PC || !PC->GetPawn() || GetWorld()->GetTimeSeconds() < 0.5f) return;

    // Far first, so the near check starts with a closed door. Allow a full
    // frame between a press, release and observation even under NullRHI.
    const int32 Index = Step / 16;
    if (!Doors.IsValidIndex(Index))
    {
        UE_LOG(LogTemp, Display, TEXT("DB_END %d"), Doors.Num());
        SetActorTickEnabled(false);
        return;
    }
    ABenchDoor* Door = Doors[Index];
    const bool bNear = Step % 16 >= 8;
    const int32 Phase = Step++ % 8;
    if (Phase == 0)
    {
        PC->GetPawn()->SetActorLocation(Door->GetActorLocation() + FVector(bNear ? -110 : -600, 0, 100),
            false, nullptr, ETeleportType::TeleportPhysics);
    }
    if (Phase == 2 || Phase == 4)
    {
        const bool bPress = Phase == 2;
        if (bPress)
        {
            Before = Door->Panel->GetRelativeRotation().Yaw;
            StartKeys = Door->KeyCount;
        }
        PC->InputKey(FInputKeyEventArgs(nullptr, IPlatformInputDeviceMapper::Get().GetDefaultInputDevice(),
            EKeys::E, bPress ? IE_Pressed : IE_Released, bPress ? 1.f : 0.f, false, FPlatformTime::Cycles64()));
    }
    if (Phase == 7)
    {
        const bool bPrompt = Door->Hint->IsVisible() && Door->Label->GetText().ToString() == TEXT("E");
        UE_LOG(LogTemp, Display, TEXT("DB_SAMPLE %d %s %.2f %d %.2f %.2f %d"),
            Door->DoorNumber, bNear ? TEXT("near") : TEXT("far"), Door->DistanceToPawn(),
            Door->KeyCount - StartKeys, Before, Door->Panel->GetRelativeRotation().Yaw, bPrompt ? 1 : 0);
    }
}
