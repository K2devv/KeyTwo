# Android release signing key

KeyTwo's release APKs are signed with one fixed key, so each new APK installs over the old one and
keeps your data. The key files are **not** in git (see `.gitignore`):

- `keytwo-release.p12` – the keystore (PKCS#12, alias `keytwo`)
- `keytwo-release.properties` – its password

Keep both private, and back them up somewhere safe (a password manager or an encrypted drive). If the
key is lost, future APKs can't update the installed app: everyone would have to uninstall and
reinstall, after a backup.

## GitHub (the Release workflow)

The workflow reads the key from three repository secrets:

| Secret | Value |
| --- | --- |
| `KEYTWO_KEYSTORE_BASE64` | the `.p12` file, base64-encoded |
| `KEYTWO_KEYSTORE_PASSWORD` | the password from the `.properties` file |
| `KEYTWO_KEY_ALIAS` | `keytwo` |

Set them with the GitHub CLI from the project folder (Git Bash):

```sh
base64 -w0 signing/keytwo-release.p12 | gh secret set KEYTWO_KEYSTORE_BASE64
grep PASSWORD signing/keytwo-release.properties | cut -d= -f2 | tr -d '\r\n' | gh secret set KEYTWO_KEYSTORE_PASSWORD
gh secret set KEYTWO_KEY_ALIAS --body keytwo
```

## Building a signed APK on a PC (optional)

With Android Studio installed, set `KEYTWO_KEYSTORE` to the full path of the `.p12` file and
`KEYTWO_KEYSTORE_PASSWORD` to its password, then run `npm run android:sync` and
`cd android && ./gradlew assembleRelease`.

# Desktop code signing (optional, needs paid certificates)

Unsigned desktop apps work, but Windows SmartScreen says "Windows protected your PC" (More info →
Run anyway) and macOS says the app "can't be opened" until it's allowed in System Settings →
Privacy & Security. Signing removes those warnings. The Release workflow signs automatically as soon
as these repository secrets exist; until then it builds unsigned apps exactly as before.

## Windows

Buy a code-signing certificate (OV or EV) from a certificate authority such as Sectigo, DigiCert or
SSL.com. An OV certificate exported as a `.pfx` file works with these secrets; EV certificates
live on a hardware token or a cloud signing service, which needs that vendor's signing tool instead.

| Secret | Value |
| --- | --- |
| `WIN_CSC_LINK` | the `.pfx` file, base64-encoded |
| `WIN_CSC_KEY_PASSWORD` | the `.pfx` password |

```sh
base64 -w0 path/to/certificate.pfx | gh secret set WIN_CSC_LINK
gh secret set WIN_CSC_KEY_PASSWORD
```

SmartScreen also builds trust over time: a new certificate may still warn until enough people have
installed the signed app.

## macOS

Join the Apple Developer Program (USD 99 a year). In Xcode or the developer site, create a
**Developer ID Application** certificate, export it from Keychain Access as a `.p12`, and make an
app-specific password for your Apple ID at appleid.apple.com.

| Secret | Value |
| --- | --- |
| `MAC_CSC_LINK` | the `.p12` file, base64-encoded |
| `MAC_CSC_KEY_PASSWORD` | the `.p12` password |
| `APPLE_ID` | your Apple ID email |
| `APPLE_APP_SPECIFIC_PASSWORD` | the app-specific password |
| `APPLE_TEAM_ID` | your 10-character team ID |

With these set, electron-builder signs both DMGs (Intel and Apple silicon) with the hardened runtime
and sends them to Apple for notarization during the Release workflow.

Never commit certificates or passwords; keep them only in GitHub secrets and your own backup.
