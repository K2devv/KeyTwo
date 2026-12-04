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
