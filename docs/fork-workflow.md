# Fork workflow: branches, weekly sync and local builds

This fork (`origin` = `parada1104/orca`) carries a stack of voice patches on top of official Orca releases (`upstream` = `stablyai/orca`). Nothing here is ever pushed by the sync; delivery stays a human decision.

## Branches

| Branch                 | Role                                                                                                           | Worktree            |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------- |
| `main`                 | Robert's default Orca: the latest official release tag plus the patch stack. Production builds come from here. | `.worktrees/main`   |
| `dev`                  | Integration. The Orca dev runs here with the isolated profile `~/.orca-voice-dev`.                             | `.worktrees/dev`    |
| `feat/*`               | One idea each, in its own worktree. Branch from `dev`, return to `dev` once approved.                          | `.worktrees/<name>` |
| `upstream-main-backup` | The old `main` that mirrored upstream, kept once when `main` became the fork branch.                           | none                |

The stack is rebased onto release tags (`vX.Y.Z`), never onto upstream `main`.

## Weekly sync

Run from the repository root (`/Users/robert/proyectos/orca-voice`).

1. Find the newest release tag and the tag the stack sits on:

   ```sh
   git fetch upstream --tags
   NEW_TAG=$(git tag -l 'v*' --sort=-v:refname | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -1)
   OLD_TAG=$(git -C .worktrees/dev describe --tags --abbrev=0 --match 'v[0-9]*' --exclude '*-*' dev)
   echo "$OLD_TAG -> $NEW_TAG"
   ```

   Stop if they are equal. Check that the stack only holds fork commits: `git log --oneline "$OLD_TAG"..dev`.

2. Back up and rebase `dev`:

   ```sh
   BACKUP="dev-backup-$(date +%Y%m%d)"
   git branch "$BACKUP" dev
   LOCALE_MERGE="$(mktemp -d)/merge-locale-conflicts.mjs"
   git show dev:config/scripts/git/merge-locale-conflicts.mjs > "$LOCALE_MERGE"   # the first stack commits predate the script
   cd .worktrees/dev
   git config rerere.enabled true
   git rebase --onto "$NEW_TAG" "$OLD_TAG" dev
   ```

3. Resolve conflicts, keeping the behavior of both sides:
   - Code: keep upstream's change and the fork's change together (for example, both a new prop and the fork's prop). Note every resolution in the sync report.
   - Locale catalogs (`src/renderer/src/i18n/locales/*.json`): merge key by key, then continue:

     ```sh
     node "$LOCALE_MERGE" $(git diff --name-only --diff-filter=U -- 'src/renderer/src/i18n/locales/*.json')
     git add src/renderer/src/i18n/locales/
     GIT_EDITOR=true git rebase --continue
     ```

     The script stops on a key both sides changed to different values; resolve that one by hand.

4. Confirm the whole stack moved, then run the checks:

   ```sh
   git range-diff "$OLD_TAG..$BACKUP" "$NEW_TAG..dev"   # '=' unchanged, '!' adapted
   pnpm install
   pnpm run sync:localization-catalog
   pnpm check:changed --base="$NEW_TAG"
   FORK_TESTS=$(git diff --name-only --diff-filter=AM "$NEW_TAG" dev | grep -E '\.test\.(tsx?|mjs)$' || true)
   if [ -n "$FORK_TESTS" ]; then pnpm test $FORK_TESTS; fi   # with no file list pnpm test would run the whole suite
   ```

   Commit any fix on `dev` as its own commit.

5. Smoke test in the visible Orca dev (close any other dev on this profile first):

   ```sh
   ORCA_DEV_USER_DATA_PATH=$HOME/.orca-voice-dev pnpm dev
   ```

   Check: a reply's "Read this reply aloud" plays and can be stopped; "Start live mode" shows Listening, and both Esc and "Leave live mode" end it and close the mic; Settings → Voice → the speech-to-text and spoken-replies provider dialogs list the server's models and voices (macos-speech-server at `http://127.0.0.1:8080`).

6. Promote `dev` to `main` (local only):

   ```sh
   test -z "$(git -C .worktrees/main status --porcelain)" || { echo "commit or move the work in .worktrees/main first"; exit 1; }
   test -z "$(git log --oneline "$BACKUP"..main)" || { echo "main has commits the old dev lacked; bring them to dev first"; exit 1; }
   git -C .worktrees/main reset --hard dev
   ```

   The first time only, `main` was saved as `upstream-main-backup` before it was moved: `git branch upstream-main-backup main`.

## Production build

```sh
cd .worktrees/main
pnpm install:release                       # both mac architectures' native modules (build:mac packages x64 and arm64)
pnpm -C mobile install --frozen-lockfile   # the bundled mobile web app needs its own dependencies
pnpm build:mac
```

`build:mac` builds both architectures, needs no signing secrets and versions the app `X.Y.Z-local.<timestamp>.<sha12>` (`config/scripts/desktop-distribution/macos/build-mac-local.mjs`). Outputs land in `.worktrees/main/dist/`:

- `dist/latest-mac.yml`: the manifest to pick.
- `Orca-<version>-arm64-mac.zip` and `Orca-<version>-mac.zip` next to it (the manifest points at them by name and SHA-512, so keep them together).
- `dist/mac-arm64/Orca.app`: the unpacked app, for a quick look only.

To install, Robert opens Orca, holds Cmd+Option while choosing **Check for Updates…** and picks **Choose a Local Orca Build** ("Elegir una compilación local de Orca"), then selects `dist/latest-mac.yml`. The sync never installs the build. Orca rejects a build whose version equals the running one, and the install stops if the code signature does not match the running Orca.

## Making the fork build the default Orca

`/Applications/Orca.app` becomes the fork build and the official app stays as `/Applications/Orca - official.app` to go back. The profile does not move: the local build has the official `appId` (`com.stablyai.orca`) and product name (`config/electron-builder.config.cjs`), and a packaged app ignores `ORCA_DEV_USER_DATA_PATH`, so both open the same userData with today's bots, chats, items, automations and settings.

Before the swap, in the running official Orca:

1. Settings → Update behavior: choose **Check** (`automaticUpdateMode: 'notify'`). The fork build still checks the official GitHub releases, and any official `1.4.291` or later counts as newer than `1.4.291-local.*`; **Check** only offers it, **Install** would replace the fork on the next restart. The setting lives in the shared profile, so it carries over.
2. Make sure the official app is not newer than the fork's base version (`package.json` `version`). The fork opens stores saved by a newer Orca read-only; rebase onto that tag first if it is.
3. Quit Orca.

Then, from `.worktrees/main`:

```sh
docs/install-fork.sh                 # installs dist/mac-arm64/Orca.app (or a path you pass)
docs/install-fork.sh --rollback      # puts the official app back
```

The script refuses while Orca runs, checks that the build's bundle id matches the installed one and that its version is `*-local.*`, moves the official app aside once, and on later runs replaces the previous fork build (kept as `Orca - fork previous.app`). It never touches the profile.

The local build is not signed with the official certificate, so on the first launch macOS may ask once for Keychain access to "Orca Safe Storage" (allow it, or saved keys stay unreadable) and for folder permissions again. Going back to an older official version opens stores the fork upgraded read-only until that official version catches up.

## Rules

- No push, no pull request, nothing written to `~/.orca`, no secrets in the repo.
- `feat/bot-voice-tts` and `feat/bot-voice-live` are frozen backups of the original stack.
