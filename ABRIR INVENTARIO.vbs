Set s = CreateObject("WScript.Shell")
Set f = CreateObject("Scripting.FileSystemObject")
d = f.GetParentFolderName(WScript.ScriptFullName)
s.CurrentDirectory = d
On Error Resume Next
s.Run "pyw -3 """ & d & "\servidor.py""", 0, False
If Err.Number <> 0 Then MsgBox "No se encuentra Python en este ordenador.", 48, "Inventario con Foto"
