const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Generates an autounattend.xml: GPT/UEFI partitioning, local admin with RDP enabled, no prompts. */
export function autounattend(o: { computerName: string; user: string; password: string; imageIndex: number; productKey?: string; timezone: string; seal?: boolean; virtio?: string }) {
  const key = o.productKey ? `<ProductKey><Key>${x(o.productKey)}</Key><WillShowUI>OnError</WillShowUI></ProductKey>` : '';
  const cmds = [
    'reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Terminal Server" /v fDenyTSConnections /t REG_DWORD /d 0 /f',
    'reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Terminal Server\\WinStations\\RDP-Tcp" /v UserAuthentication /t REG_DWORD /d 0 /f',
    'netsh advfirewall firewall set rule group="remote desktop" new enable=Yes',
    'powershell -NoProfile -Command "Set-Service TermService -StartupType Automatic; Start-Service TermService"',
    'powercfg /change standby-timeout-ac 0',
    'powercfg /change monitor-timeout-ac 0',
    'powercfg /hibernate off',
    'netsh advfirewall firewall add rule name="ICMPv4 echo in" protocol=icmpv4:8,any dir=in action=allow',
  ];
  if (o.seal) cmds.push('powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=(Get-Volume -FileSystemLabel UNATTEND).DriveLetter; & ($d+\':\\hpc-seal.ps1\')"');
  const first = cmds.map((c, i) => `<SynchronousCommand wcm:action="add"><Order>${i + 1}</Order><CommandLine>${x(c)}</CommandLine></SynchronousCommand>`).join('');
  const drv = o.virtio ? `<component name="Microsoft-Windows-PnpCustomizationsWinPE" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS"><DriverPaths>${['D', 'E', 'F', 'G', 'H', 'I'].map((l, i) => `<PathAndCredentials wcm:action="add" wcm:keyValue="${i + 1}"><Path>${l}:\\vioscsi\\${o.virtio}\\amd64</Path></PathAndCredentials>`).join('')}</DriverPaths></component>` : '';
  const bypass = ['BypassTPMCheck', 'BypassSecureBootCheck', 'BypassRAMCheck', 'BypassCPUCheck']
    .map((n, i) => `<RunSynchronousCommand wcm:action="add"><Order>${i + 1}</Order><Path>reg add HKLM\\SYSTEM\\Setup\\LabConfig /v ${n} /t REG_DWORD /d 1 /f</Path></RunSynchronousCommand>`)
    .join('');
  return `<?xml version="1.0" encoding="utf-8"?>
<unattend xmlns="urn:schemas-microsoft-com:unattend" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
  <settings pass="windowsPE">
    ${drv}
    <component name="Microsoft-Windows-International-Core-WinPE" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <SetupUILanguage><UILanguage>en-US</UILanguage></SetupUILanguage>
      <InputLocale>en-US</InputLocale><SystemLocale>en-US</SystemLocale><UILanguage>en-US</UILanguage><UserLocale>en-US</UserLocale>
    </component>
    <component name="Microsoft-Windows-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <RunSynchronous>${bypass}</RunSynchronous>
      <DiskConfiguration>
        <Disk wcm:action="add">
          <DiskID>0</DiskID><WillWipeDisk>true</WillWipeDisk>
          <CreatePartitions>
            <CreatePartition wcm:action="add"><Order>1</Order><Type>EFI</Type><Size>300</Size></CreatePartition>
            <CreatePartition wcm:action="add"><Order>2</Order><Type>MSR</Type><Size>16</Size></CreatePartition>
            <CreatePartition wcm:action="add"><Order>3</Order><Type>Primary</Type><Extend>true</Extend></CreatePartition>
          </CreatePartitions>
          <ModifyPartitions>
            <ModifyPartition wcm:action="add"><Order>1</Order><PartitionID>1</PartitionID><Format>FAT32</Format><Label>System</Label></ModifyPartition>
            <ModifyPartition wcm:action="add"><Order>2</Order><PartitionID>2</PartitionID></ModifyPartition>
            <ModifyPartition wcm:action="add"><Order>3</Order><PartitionID>3</PartitionID><Format>NTFS</Format><Label>Windows</Label><Letter>C</Letter></ModifyPartition>
          </ModifyPartitions>
        </Disk>
      </DiskConfiguration>
      <ImageInstall><OSImage>
        <InstallFrom><MetaData wcm:action="add"><Key>/IMAGE/INDEX</Key><Value>${o.imageIndex}</Value></MetaData></InstallFrom>
        <InstallTo><DiskID>0</DiskID><PartitionID>3</PartitionID></InstallTo>
      </OSImage></ImageInstall>
      <UserData><AcceptEula>true</AcceptEula>${key}</UserData>
    </component>
  </settings>
  <settings pass="specialize">
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <ComputerName>${x(o.computerName)}</ComputerName><TimeZone>${x(o.timezone)}</TimeZone>
    </component>
  </settings>
  <settings pass="oobeSystem">
    <component name="Microsoft-Windows-International-Core" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <InputLocale>en-US</InputLocale><SystemLocale>en-US</SystemLocale><UILanguage>en-US</UILanguage><UserLocale>en-US</UserLocale>
    </component>
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <OOBE>
        <HideEULAPage>true</HideEULAPage><HideLocalAccountScreen>true</HideLocalAccountScreen><HideOEMRegistrationScreen>true</HideOEMRegistrationScreen>
        <HideOnlineAccountScreens>true</HideOnlineAccountScreens><HideWirelessSetupInOOBE>true</HideWirelessSetupInOOBE>
        <ProtectYourPC>3</ProtectYourPC><NetworkLocation>Work</NetworkLocation><SkipMachineOOBE>true</SkipMachineOOBE><SkipUserOOBE>true</SkipUserOOBE>
      </OOBE>
      <UserAccounts>
        <LocalAccounts><LocalAccount wcm:action="add">
          <Name>${x(o.user)}</Name><Group>Administrators</Group><DisplayName>${x(o.user)}</DisplayName>
          <Password><Value>${x(o.password)}</Value><PlainText>true</PlainText></Password>
        </LocalAccount></LocalAccounts>
      </UserAccounts>
      <AutoLogon><Enabled>true</Enabled><LogonCount>1</LogonCount><Username>${x(o.user)}</Username><Password><Value>${x(o.password)}</Value><PlainText>true</PlainText></Password></AutoLogon>
      <FirstLogonCommands>${first}</FirstLogonCommands>
    </component>
  </settings>
</unattend>
`;
}

/** Files that turn a freshly installed Windows into a reusable template: sysprep, then personalise each clone at first boot from a tiny config CD. */
export const TPL_USER = 'rdpadmin';
export function sealFiles(timezone = 'UTC', virtio?: string): Record<string, string> {
  const sysprep = `<?xml version="1.0" encoding="utf-8"?>
<unattend xmlns="urn:schemas-microsoft-com:unattend" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
  <settings pass="specialize">
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <ComputerName>*</ComputerName><TimeZone>${x(timezone)}</TimeZone>
    </component>
  </settings>
  <settings pass="oobeSystem">
    <component name="Microsoft-Windows-International-Core" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <InputLocale>en-US</InputLocale><SystemLocale>en-US</SystemLocale><UILanguage>en-US</UILanguage><UserLocale>en-US</UserLocale>
    </component>
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <OOBE>
        <HideEULAPage>true</HideEULAPage><HideLocalAccountScreen>true</HideLocalAccountScreen><HideOEMRegistrationScreen>true</HideOEMRegistrationScreen>
        <HideOnlineAccountScreens>true</HideOnlineAccountScreens><HideWirelessSetupInOOBE>true</HideWirelessSetupInOOBE>
        <ProtectYourPC>3</ProtectYourPC><NetworkLocation>Work</NetworkLocation><SkipMachineOOBE>true</SkipMachineOOBE><SkipUserOOBE>true</SkipUserOOBE>
      </OOBE>
    </component>
  </settings>
</unattend>
`;
  const seal = `$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
New-Item -ItemType Directory -Force C:\\hpc | Out-Null
Copy-Item "$src\\hpc-apply.ps1" C:\\hpc\\ -Force
Copy-Item "$src\\hpc-sysprep.xml" C:\\hpc\\ -Force
New-Item -ItemType Directory -Force C:\\Windows\\Setup\\Scripts | Out-Null
Copy-Item "$src\\SetupComplete.cmd" C:\\Windows\\Setup\\Scripts\\ -Force
schtasks /create /tn HPC-Apply /sc onstart /ru SYSTEM /rl HIGHEST /f /tr "powershell -NoProfile -ExecutionPolicy Bypass -File C:\\hpc\\hpc-apply.ps1" | Out-Null
${virtio ? `$vd = (Get-Volume | Where-Object { $_.FileSystemLabel -like 'virtio-win*' -and $_.DriveLetter } | Select-Object -First 1).DriveLetter
foreach ($n in 'NetKVM', 'vioscsi', 'Balloon', 'vioserial') { $inf = Get-ChildItem "$($vd):\\$n\\${virtio}\\amd64\\*.inf" -ErrorAction SilentlyContinue | Select-Object -First 1; if ($inf) { pnputil /add-driver $inf.FullName /install | Out-Null } }
` : ''}try {
  # Setup carves a recovery partition out of the end of C:, which would block growing C: when the disk is enlarged; drop it (WinRE moves into C:)
  reagentc /disable | Out-Null
  Get-Partition -DiskNumber 0 | Where-Object { $_.Type -eq 'Recovery' } | Remove-Partition -Confirm:$false
  Resize-Partition -DriveLetter C -Size (Get-PartitionSupportedSize -DriveLetter C).SizeMax
} catch { }
Start-Sleep 15
Start-Process -FilePath C:\\Windows\\System32\\Sysprep\\sysprep.exe -ArgumentList '/generalize','/oobe','/shutdown','/quiet','/unattend:C:\\hpc\\hpc-sysprep.xml' -Wait
`;
  const apply = `$ErrorActionPreference = 'SilentlyContinue'
Start-Transcript -Path C:\\hpc\\apply.log -Append | Out-Null
$cfg = $null
for ($i = 0; $i -lt 60 -and -not $cfg; $i++) {
  $v = Get-Volume | Where-Object { $_.FileSystemLabel -eq 'HPCCFG' -and $_.DriveLetter } | Select-Object -First 1
  if ($v) { $p = "$($v.DriveLetter):\\hpc-config.json"; if (Test-Path $p) { $cfg = Get-Content $p -Raw | ConvertFrom-Json } }
  if (-not $cfg) { Start-Sleep 3 }
}
if (-not $cfg) { exit }
try { $fs = [IO.File]::Open("C:\\hpc\\applied-$($cfg.id)", 'CreateNew'); $fs.Close() } catch { exit }
$sec = ConvertTo-SecureString $cfg.password -AsPlainText -Force
Set-LocalUser -Name '${TPL_USER}' -Password $sec -PasswordNeverExpires $true
Enable-LocalUser -Name '${TPL_USER}'
if ($cfg.user -and $cfg.user -ne '${TPL_USER}') { Rename-LocalUser -Name '${TPL_USER}' -NewName $cfg.user }
if ($cfg.timezone) { Set-TimeZone -Id $cfg.timezone }
Update-HostStorageCache
$max = (Get-PartitionSupportedSize -DriveLetter C).SizeMax
if ($max -gt (Get-Partition -DriveLetter C).Size + 100MB) { Resize-Partition -DriveLetter C -Size $max }
if ($cfg.computerName -and $env:COMPUTERNAME -ne $cfg.computerName) { Rename-Computer -NewName $cfg.computerName -Force; Restart-Computer -Force }
`;
  const setup = `@echo off\r\npowershell -NoProfile -ExecutionPolicy Bypass -File C:\\hpc\\hpc-apply.ps1\r\n`;
  return { 'hpc-seal.ps1': seal, 'hpc-apply.ps1': apply, 'hpc-sysprep.xml': sysprep, 'SetupComplete.cmd': setup };
}
