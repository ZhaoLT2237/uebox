#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "BenchDoor.generated.h"

// Assets in the exercise inherit these editable defaults. The probe never reads
// their values to decide whether a door moved or the hint appeared.
UCLASS()
class ABenchDoor : public AActor
{
    GENERATED_BODY()
public:
    ABenchDoor();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;

    UPROPERTY(EditInstanceOnly, Category="Door") int32 DoorNumber = 0;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Door") float OpenAngle = 90;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Door") float UseDistance = 200;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Door") bool bLocked = false;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Door") FString Prompt = TEXT("E");
    UPROPERTY(VisibleAnywhere, Category="Door") TObjectPtr<class UStaticMeshComponent> Panel;
    UPROPERTY(VisibleAnywhere, Category="Door") TObjectPtr<class UWidgetComponent> Hint;
    UPROPERTY(Transient) TObjectPtr<class UTextBlock> Label;

    int32 KeyCount = 0;
    float DistanceToPawn() const;

private:
    void Interact();
};

// Only active in test sessions with -DoorBenchProbe. Sends input through the
// player controller, not by calling Interact or changing the panel directly.
UCLASS()
class ABenchProbe : public AActor
{
    GENERATED_BODY()
public:
    ABenchProbe();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
private:
    UPROPERTY() TArray<TObjectPtr<ABenchDoor>> Doors;
    int32 Step = 0;
    int32 StartKeys = 0;
    float Before = 0;
};
