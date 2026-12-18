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
; The frozen app creates SiegeReplayLabMutex. AppMutex is deliberately not used:
; with /SUPPRESSMSGBOXES its "app is running" prompt cancels the silent update
; before the old app finishes exiting. [Code] checks and waits instead.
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
Filename: "{app}\{#AppExeName}"; Parameters: "{code:SrlPortArgs}"; Flags: nowait runasoriginaluser; Check: SrlRelaunchRequested

[Code]
const
  SrlMutexName = 'SiegeReplayLabMutex';
  SrlPollMilliseconds = 250;
  SrlWaitMilliseconds = 60000;

function SrlRelaunchRequested: Boolean;
begin
  Result := ExpandConstant('{param:SRLRELAUNCH|0}') = '1';
end;

function SrlPortArgs(Param: String): String;
var
  Port: Integer;
begin
  Result := '';
  Port := StrToIntDef(ExpandConstant('{param:SRLPORT|0}'), 0);
  if (Port > 0) and (Port <= 65535) then
    Result := '--port ' + IntToStr(Port);
end;

function SrlWaitForMutexRelease: Boolean;
var
  Waited: Integer;
begin
  Waited := 0;
  while CheckForMutexes(SrlMutexName) and (Waited < SrlWaitMilliseconds) do
  begin
    Sleep(SrlPollMilliseconds);
    Waited := Waited + SrlPollMilliseconds;
  end;
  Result := not CheckForMutexes(SrlMutexName);
end;

function InitializeSetup: Boolean;
var
  Answer: Integer;
begin
  Result := True;
  if not CheckForMutexes(SrlMutexName) then
    Exit;
  if SrlRelaunchRequested or WizardSilent then
  begin
    // Silent update: the old app has already launched Setup and is shutting
    // down. Wait for it instead of letting the suppressed message cancel us.
    // Any other silent install also waits rather than showing a script
    // MsgBox, which /SUPPRESSMSGBOXES cannot suppress.
    Result := SrlWaitForMutexRelease;
    if not Result then
      Log('Siege Replay Lab is still running; the silent install was aborted after 60 seconds.');
  end
  else
  begin
    while CheckForMutexes(SrlMutexName) do
    begin
      Answer := MsgBox('Siege Replay Lab is still running. Quit it, then choose Retry to continue, or Cancel to stop.',
        mbError, MB_RETRYCANCEL);
      if Answer <> IDRETRY then
      begin
        Result := False;
        Exit;
      end;
    end;
  end;
end;

function InitializeUninstall: Boolean;
var
  Answer: Integer;
begin
  Result := True;
  if UninstallSilent then
  begin
    // A silent uninstall must not block on a script dialog: wait, then abort.
    Result := SrlWaitForMutexRelease;
    if not Result then
      Log('Siege Replay Lab is still running; the silent uninstall was aborted after 60 seconds.');
    Exit;
  end;
  while CheckForMutexes(SrlMutexName) do
  begin
    Answer := MsgBox('Siege Replay Lab is still running. Quit it, then choose Retry to continue, or Cancel to stop the uninstall.',
      mbError, MB_RETRYCANCEL);
    if Answer <> IDRETRY then
    begin
      Result := False;
      Exit;
    end;
  end;
end;
