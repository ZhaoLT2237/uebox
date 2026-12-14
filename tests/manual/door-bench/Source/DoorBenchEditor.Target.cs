using UnrealBuildTool;

public class DoorBenchEditorTarget : TargetRules
{
    public DoorBenchEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.V6;
        IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_7;
        ExtraModuleNames.Add("DoorBench");
    }
}
