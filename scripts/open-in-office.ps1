# Opens generated documents in the real Office apps and saves pictures of them.
# A damaged file fails here instead of in front of a user.
# Usage: powershell -File scripts/open-in-office.ps1 <folder>
param([string]$Folder)
if (Get-Process POWERPNT, WINWORD, EXCEL -ErrorAction SilentlyContinue) { throw 'Close Office first, so this cannot disturb your open files.' }

$powerpoint = {
  param([string]$path, [string]$out)
  $app = New-Object -ComObject PowerPoint.Application
  try {
    $p = $app.Presentations.Open($path, -1, 0, 0)
    $p.SaveAs("$out-png", 18)
    $over = @()
    foreach ($s in $p.Slides) {
      foreach ($sh in $s.Shapes) {
        if ($sh.HasTextFrame -and $sh.TextFrame.HasText -and $sh.TextFrame.TextRange.BoundHeight -gt $sh.Height * 1.03 + 8) {
          $over += "slide $($s.SlideIndex) '$($sh.Name)' needs $([int]$sh.TextFrame.TextRange.BoundHeight)pt, has $([int]$sh.Height)pt"
        }
      }
    }
    "$($p.Slides.Count) slides$(if ($over) { '  OVERFLOW ' + ($over -join '; ') })"
    $p.Close()
  } finally { $app.Quit() }
}
$word = {
  param([string]$path, [string]$out)
  $app = New-Object -ComObject Word.Application
  $app.DisplayAlerts = 0
  try {
    $d = $app.Documents.Open($path, $false, $true)
    $d.ExportAsFixedFormat("$out-docx.pdf", 17)
    "$($d.ComputeStatistics(2)) pages, $($d.Tables.Count) tables"
    $d.Close($false)
  } finally { $app.Quit() }
}
$excel = {
  param([string]$path, [string]$out)
  $app = New-Object -ComObject Excel.Application
  $app.DisplayAlerts = $false
  try {
    $b = $app.Workbooks.Open($path, 0, $true)
    foreach ($s in $b.Worksheets) {
      $formulas = 0; $cells = @()
      foreach ($c in $s.UsedRange.Cells) { if ($c.HasFormula) { $formulas++ }; $cells += "$($c.Text)" }
      "[$($s.Name)] rtl=$($s.DisplayRightToLeft) formulas=$formulas sumB=$($app.WorksheetFunction.Sum($s.Columns(2))) :: $($cells -join ' | ')"
    }
    $b.Close($false)
  } finally { $app.Quit() }
}

$failed = 0
foreach ($f in Get-ChildItem $Folder -Include *.pptx, *.docx, *.xlsx -Recurse) {
  $code = switch ($f.Extension) { '.pptx' { $powerpoint } '.docx' { $word } '.xlsx' { $excel } }
  # One job per file, so an app that stalls on one document can't block the rest.
  $job = Start-Job -ScriptBlock $code -ArgumentList $f.FullName, (Join-Path $f.DirectoryName $f.BaseName)
  $done = Wait-Job $job -Timeout 60
  $text = (Receive-Job $job -ErrorAction SilentlyContinue -ErrorVariable problem) -join "`n     "
  if (-not $done) { $problem = 'no answer within 60 seconds' }
  if ($problem) { $failed++; "FAIL $($f.Name): $problem" } else { "ok   $($f.Name): $text" }
  Remove-Job $job -Force
  Get-Process POWERPNT, WINWORD, EXCEL -ErrorAction SilentlyContinue | Where-Object { -not $_.MainWindowTitle } | Stop-Process -Force
}
if ($failed) { "$failed FILES FAILED"; exit 1 } else { 'ALL FILES OPEN' }
