# Signing the Bayan installer

Windows shows *"Windows protected your PC"* (SmartScreen) for programs that aren't signed by a trusted publisher. To remove it, the installer has to be signed with a **code-signing certificate issued to you or your company** by a trusted authority. Nobody else can create that certificate for you: the issuer verifies your identity first.

The build is already set up for signing. Once you have a certificate, set a few environment variables and run `npm run dist`. Both `Bayan-Setup.exe` and `Bayan-Portable.exe` (and the app inside them) get signed and timestamped.

> **About reputation.** Signing replaces "Unknown publisher" with your name right away. SmartScreen also weighs *reputation*: a brand-new certificate can still trigger the warning for the first downloads until enough people have installed the app. Since 2024 this also applies to EV certificates. Microsoft's own Trusted Signing (option 1) and the Microsoft Store (option 3) build reputation fastest.

---

## Option 1: Azure Trusted Signing (recommended)

Microsoft's signing service. No hardware token, and certificates are renewed automatically. At the time of writing it costs about US $10/month. Eligibility is limited (organizations, and individual developers in some countries), so check the current requirements in the Azure portal.

1. In the [Azure portal](https://portal.azure.com), create a **Trusted Signing account**, complete **identity validation**, and create a **certificate profile** (type *Public Trust*).
2. Create an **app registration** (service principal) and give it the role **Trusted Signing Certificate Profile Signer** on the account.
3. Set these environment variables, then build:

```powershell
$env:AZURE_TENANT_ID      = "<tenant id>"
$env:AZURE_CLIENT_ID      = "<app registration client id>"
$env:AZURE_CLIENT_SECRET  = "<app registration secret>"
$env:AZURE_SIGN_ENDPOINT  = "https://<region>.codesigning.azure.net/"
$env:AZURE_SIGN_ACCOUNT   = "<trusted signing account name>"
$env:AZURE_SIGN_PROFILE   = "<certificate profile name>"
$env:AZURE_SIGN_PUBLISHER = "<publisher name exactly as on the certificate>"
npm run dist
```

## Option 2: A code-signing certificate from a certificate authority

Buy an **OV code-signing certificate** from a CA such as DigiCert, Sectigo, SSL.com or Certum. Certum offers a lower-cost certificate for open-source developers. Since June 2023, the private key must live on a **USB hardware token** or in the CA's **cloud HSM**.

**USB token or cloud HSM (the usual case).** Install the CA's driver or client. The certificate then appears in Windows' certificate store. Find its thumbprint and build:

```powershell
Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert | Select-Object Subject, Thumbprint
$env:BAYAN_CERT_SHA1 = "<thumbprint>"
npm run dist
```

**A .pfx file** (older certificates, or a company-internal one):

```powershell
$env:CSC_LINK         = "C:\path\to\certificate.pfx"
$env:CSC_KEY_PASSWORD = "<pfx password>"
npm run dist
```

## Option 3: Publish through the Microsoft Store

Apps installed from the Store are signed by Microsoft and never show the SmartScreen warning. This needs a Partner Center developer account and an MSIX package. electron-builder can produce one (`appx` target); ask if you want it added.

## Company-internal only

If Bayan is only used inside one organization, IT can sign it with an internal certificate and trust that certificate on company PCs through Group Policy. This doesn't help anyone outside the organization.

---

## Making sure a release is signed

Set `BAYAN_REQUIRE_SIGNING=1` before `npm run dist`. The build then **fails** instead of quietly producing unsigned files.

To check a finished file:

```powershell
Get-AuthenticodeSignature .\release\Bayan-Setup-0.1.0.exe | Format-List Status, SignerCertificate, TimeStamperCertificate
```

`Status : Valid`, with your name as the signer, means the file is signed correctly.

The signing setup lives in [`electron-builder.config.cjs`](../electron-builder.config.cjs). No certificates or passwords are stored in the project.
