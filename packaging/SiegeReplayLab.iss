; Inno Setup script for the per-user Siege Replay Lab installer.
;
; Build with scripts/build-release.ps1, which passes:
;   /DAppVersion=<semver> /DSourceDir=<PyInstaller onedir> /DSetupIconFile=<ico>
; The installer must stay compatible with the updater CLI contract:
;   /SILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS /SRLRELAUNCH=1

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\build\pyinstaller\dist\SiegeReplayLab"
#endif
#ifndef SetupIconFile
  #define SetupIconFile "..\build\siege-replay-lab.ico"
#endif

#define AppName "Siege Replay Lab"
#define AppExeName "SiegeReplayLab.exe"

[Setup]
; This AppId must never change: it identifies upgrades of the same app.
AppId={{EE2DB3C4-CD16-4FA5-BC3C-0BA13430F07A}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher=MrDesjardins
AppPublisherURL=https://github.com/MrDesjardins/siege-replay-lab
AppSupportURL=https://github.com/MrDesjardins/siege-replay-lab/issues
DefaultDirName={localappdata}\Programs\SiegeReplayLab
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist\release
OutputBaseFilename=SiegeReplayLab-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
SetupIconFile={#SetupIconFile}
UninstallDisplayIcon={app}\{#AppExeName}
UninstallDisplayName={#AppName}
; The frozen app creates this mutex; CloseApplications lets Setup ask it to quit.
AppMutex=SiegeReplayLabMutex
CloseApplications=yes
RestartApplications=no
; User data in %LOCALAPPDATA%\SiegeReplayLab is deliberately left alone by uninstall.
ChangesAssociations=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; _internal holds the Python runtime and every bundled module. [InstallDelete]
; below removes it first so a removed module cannot linger from an older release.
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[InstallDelete]
Type: filesandordirs; Name: "{app}\_internal"

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExeName}"
Name: "{group}\Uninstall {#AppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; Tasks: desktopicon

[Run]
; Interactive install: optional "Launch Siege Replay Lab" post-install checkbox.
Filename: "{app}\{#AppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(AppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent runasoriginaluser; Check: not SrlRelaunchRequested
; Silent update: the app passed /SRLRELAUNCH=1, so relaunch it after a silent install.
Filename: "{app}\{#AppExeName}"; Flags: nowait runasoriginaluser; Check: SrlRelaunchRequested

[Code]
function SrlRelaunchRequested: Boolean;
begin
  Result := ExpandConstant('{param:SRLRELAUNCH|0}') = '1';
end;
