$ErrorActionPreference = 'Stop'

if (-not [Console]::IsOutputRedirected) {
    exit 1
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class SamePageCredential {
    [StructLayout(LayoutKind.Sequential)]
    private struct Credential {
        public UInt32 Flags;
        public UInt32 Type;
        public IntPtr TargetName;
        public IntPtr Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public UInt32 BlobSize;
        public IntPtr Blob;
        public UInt32 Persist;
        public UInt32 AttributeCount;
        public IntPtr Attributes;
        public IntPtr TargetAlias;
        public IntPtr UserName;
    }

    [DllImport("Advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredRead(string target, UInt32 type, UInt32 flags, out IntPtr result);

    [DllImport("Advapi32.dll")]
    private static extern void CredFree(IntPtr credential);

    public static void WriteToPrivatePipe() {
        IntPtr result;
        if (!CredRead("zhihu-cli:access-secret", 1, 0, out result))
            throw new InvalidOperationException("Zhihu credential is unavailable.");
        try {
            var credential = (Credential)Marshal.PtrToStructure(result, typeof(Credential));
            if (credential.BlobSize == 0 || credential.BlobSize > 4096)
                throw new InvalidOperationException("Invalid credential storage.");
            byte[] bytes = new byte[credential.BlobSize];
            try {
                Marshal.Copy(credential.Blob, bytes, 0, bytes.Length);
                var output = Console.OpenStandardOutput();
                output.Write(bytes, 0, bytes.Length);
                output.Flush();
            } finally {
                Array.Clear(bytes, 0, bytes.Length);
            }
        } finally {
            CredFree(result);
        }
    }
}
'@

try {
    [SamePageCredential]::WriteToPrivatePipe()
} catch {
    exit 1
}
