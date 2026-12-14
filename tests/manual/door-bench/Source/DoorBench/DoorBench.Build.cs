using UnrealBuildTool;

public class DoorBench : ModuleRules
{
    public DoorBench(ReadOnlyTargetRules Target) : base(Target)
    {
        PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "InputCore", "ApplicationCore", "UMG" });
    }
}
