@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
set "BASE=https://github.com/wjy20040414-eng/GPU-Study/releases/download/v2.0.1"
set "ZIPNAME=GPU-Study-v2.0.1-Windows.zip"
set "DIGEST=cf485b87067653b945e5efb9fdbf0904b34f6cecf63d3f73336e8d7a64e6a27f"
set "PARTDIR=GPU-Study-v2.0.1.parts"
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "CURL=%SystemRoot%\System32\curl.exe"
echo GPU-Study v2.0.1 for Windows x64
echo Downloads files from wjy20040414-eng/GPU-Study on GitHub.
echo Keep 11 GB free for the parts, ZIP and extracted app.
echo This script does not install or run the downloaded app.
echo.
if not exist "%PS%" goto failed
if not exist "%CURL%" goto failed
if not exist "%ZIPNAME%" goto work
set "VERIFY=%ZIPNAME%"
set "EXPECTED=%DIGEST%"
call :verify
if not errorlevel 1 goto success
echo An existing ZIP has a different checksum. Please choose an empty directory.
goto failed

:work
if not exist "%PARTDIR%\" mkdir "%PARTDIR%"
if not exist "%PARTDIR%\" goto failed
call :part 001 744757672ef94a042b8c7030ec25792347a47f2988c9d45c8d824f5f5688bd0a
if errorlevel 1 goto failed
call :part 002 b975871e84950376577dcabfe136427f6f373366a459c1043b6e2fc9e58c9118
if errorlevel 1 goto failed
call :part 003 1d9131007ef097cc01dcf2aa5c8ada027a65753fa700f204caeb89b1cc643c83
if errorlevel 1 goto failed
call :part 004 44f080bb127fc0e2c7365b4fac633803d13f3e507c7459f6ad18ddd600bae1b6
if errorlevel 1 goto failed
call :part 005 89166a51d8cd83eaecc065184b7049bdb4b8445c529de9c8b0da4796616b09f0
if errorlevel 1 goto failed
call :part 006 80a73e89d8a0e7f27fe18e11604c5299285a292a799a0524da93f717bbdcad24
if errorlevel 1 goto failed
call :part 007 2920500a70553a0d7d83b1078ef5649e41314e195a6ddce79b88f115b79683d6
if errorlevel 1 goto failed
call :part 008 4590d962a4ff3ed4ca4e01259169d152270ab47a224ed83f106e9b2a1c46522b
if errorlevel 1 goto failed
call :part 009 ab28cdd734c14304704da3076a811780b78d0be12ceb79b73d68aa9a2d02c629
if errorlevel 1 goto failed
call :part 010 04f44348272a4820e9802b171a094cbc82fd363b7b10a8b459a057ee4c85416d
if errorlevel 1 goto failed
call :part 011 f5510820eb278c2e99e582b9bea4c833992a83170e299cceb9632dcfa61b1d42
if errorlevel 1 goto failed
call :part 012 bfecf91b646fadb17ce5b95a906ee419548948779ffbb3c39961fb2988b02b2f
if errorlevel 1 goto failed
call :part 013 38ab099de0a516d4fdc1d459d17e1a3be9348ef3ed5433a204466bc41b7cca32
if errorlevel 1 goto failed
call :part 014 18628369ae03626ca77b52a1d52096f68a3bc8972c6ef93b6f2ea89f1332cd1f
if errorlevel 1 goto failed
call :part 015 001f3532c698e71383ab1aa01c53328ac07c8a4b3ce7595726690525146ff52d
if errorlevel 1 goto failed
call :part 016 a5c96258d7633b936b09e93b08ac97d129cee9c2eac5c31b141447fefba1945c
if errorlevel 1 goto failed
call :part 017 678a775c4219649953b9719f0b72e7d1ed86d1994bcdde0022c6084dd2131c69
if errorlevel 1 goto failed
call :part 018 e5b3799bb3466a23dc171055ae32d44f42602e9af0a4466b0e15b27fdc4221ba
if errorlevel 1 goto failed
call :part 019 1092b79e3703d66f47dfd33e6ebeccefe92344f7e480dc02034b7bcb23b9e31b
if errorlevel 1 goto failed
call :part 020 de8695214204f14f185a105a69eecf53ce4dc0252dcab6544e6a30b103f74357
if errorlevel 1 goto failed
call :part 021 33d348113831c1fbe7cf0a1c814948b1052f6cabf97274783b6101b98f153dc4
if errorlevel 1 goto failed
call :part 022 c627bba27ec8b47db796c4fe9a006d55dad4a7671252076aa01e12d0183837c9
if errorlevel 1 goto failed
call :part 023 621e715e1b5edfa36f683b85846664d9696e43f1240cb2611cf89ef39ef40890
if errorlevel 1 goto failed
call :part 024 60259bcb1ff85a44e5ccd7862663260f5a84f83544b084495746026780b7f99a
if errorlevel 1 goto failed
call :part 025 c1b54f3dea3d06f9c4805966ec22caf8336f4d9713c08db4d9601e354acd529e
if errorlevel 1 goto failed
call :part 026 446133e32a8f946dd465e543db3b487bbfc39c0b98a67b32188384d1b4e230c2
if errorlevel 1 goto failed
call :part 027 57feb44350ff89545107f66239f5a12445dd759db16734dd9f44771f57ce11a5
if errorlevel 1 goto failed
call :part 028 f47f91d87b3053b0b3606c4fb3053dd4ab001645c3889078c0d86201705b5a5d
if errorlevel 1 goto failed
call :part 029 c133158c6b15d5a279de9a658b0ccea785a20e47e418977b4390cf7004ffd3be
if errorlevel 1 goto failed
call :part 030 d8e38b47f7505136d61313d52ee9148fc77d2396f2d8bdb57dc3cd8416c857bb
if errorlevel 1 goto failed
call :part 031 ac9f4d5ef06ca2b4c295c1ab490e6c31ac4ff5094fe5e8ecfef93fa84ec18599
if errorlevel 1 goto failed
call :part 032 b5c2718869b8fafc636b7bcd3bcabe424171b340b1f9aa6dbe6d09c6c5c87e39
if errorlevel 1 goto failed
call :part 033 2eb82713606467149eddb461c2a0eab190b153f30ae7ac6722f6f850a4545033
if errorlevel 1 goto failed
call :part 034 1562ae1bf56d1f723af37d0ea3592d6b43fda1d7d5e633601c7f38bc49247ec8
if errorlevel 1 goto failed
call :part 035 daed59c1c25612e14384b100c9291ab5757c0ad02bb7aba4262672049ba32dc8
if errorlevel 1 goto failed
call :part 036 130bbc811a5096475a0dc47883e175b70dbe169746916cbbbd59f10dbe97f553
if errorlevel 1 goto failed
echo.
echo Combining all verified parts. Please wait...
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; function Get-StudyDigest([string]$Path){$f=[System.IO.File]::OpenRead($Path);$h=[System.Security.Cryptography.SHA256]::Create();try{[BitConverter]::ToString($h.ComputeHash($f)).Replace('-','')}finally{$f.Dispose();$h.Dispose()}}; $target=[IO.Path]::GetFullPath($env:ZIPNAME); $temp=$target+'.'+[guid]::NewGuid().ToString('N')+'.partial'; $dest=[IO.File]::Open($temp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write); try { foreach($i in 1..36){ $inputFile=[IO.Path]::Combine($env:PARTDIR,($env:ZIPNAME+'.'+$i.ToString('000'))); $src=[IO.File]::OpenRead($inputFile); try{$src.CopyTo($dest,1048576)}finally{$src.Dispose()} } } finally { $dest.Dispose() }; if ((Get-StudyDigest $temp) -ne $env:DIGEST){throw 'Checksum mismatch'}; [IO.File]::Move($temp,$target)"
if errorlevel 1 goto failed

:success
echo.
echo Verified: %ZIPNAME%
echo Extract this ZIP and double-click the standalone EXE in GPU-Study.
echo The verified ZIP is complete. The parts folder is now optional.
popd
if /i not "%~1"=="--no-pause" pause
exit /b 0

:part
set "EXPECTED=%~2"
set "FILENAME=%ZIPNAME%.%~1"
set "VERIFY=%PARTDIR%\%FILENAME%"
echo [%~1/36] %FILENAME%
if not exist "%VERIFY%" goto transfer
call :verify
if not errorlevel 1 exit /b 0
echo Checksum mismatch. Retrying this part.
:transfer
"%CURL%" --disable --fail --location --proto "=https" --proto-redir "=https" --show-error --progress-bar --connect-timeout 30 --retry 4 --retry-delay 3 --output "%VERIFY%" "%BASE%/%FILENAME%"
if errorlevel 1 exit /b 1
call :verify
exit /b %errorlevel%

:verify
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; function Get-StudyDigest([string]$Path){$f=[System.IO.File]::OpenRead($Path);$h=[System.Security.Cryptography.SHA256]::Create();try{[BitConverter]::ToString($h.ComputeHash($f)).Replace('-','')}finally{$f.Dispose();$h.Dispose()}}; if ((Get-StudyDigest $env:VERIFY) -ne $env:EXPECTED) {exit 1}"
exit /b %errorlevel%

:failed
echo.
echo Setup incomplete. Check network, disk space, curl.exe and Windows PowerShell.
echo Start this file again to reuse already verified parts.
popd
if /i not "%~1"=="--no-pause" pause
exit /b 1
