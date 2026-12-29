# .github

What every repository of [hyenayena](https://github.com/hyenayena) shares.

| Path | What it is |
|---|---|
| `PULL_REQUEST_TEMPLATE.md` | The text of a pull request; GitHub offers it in every repository without a template of its own |
| `release/notes.mjs` | Makes the release notes from the pull requests since the last release |
| `.github/workflows/release.yml` | Releases a module, or yenapi, when a new version reaches `main` |
| `banners/` | Pictures for the top of the releases, off for now (`BANNERS` in `release/notes.mjs`): names and lines in `banners.json`, drawn by `make.mjs` |
| `settings/settings.mjs` | Sets the rules of `main`, `develop` and the release tags, and the security features, the same everywhere |

## A release

1. A pull request from `develop` to `main` with the new version (`yena.json`, or `package.json` in yenapi), and its changes listed in the sections of the template.
2. Its check passes, it is merged.
3. The workflow makes the tag `v<version>` and the release. yena, yenadoer and yenapin build and sign theirs on a pushed tag instead. yenapi also puts its image on Docker Hub.

A new module: give it a `release.yml` like the other modules' and run `settings.mjs`. With the banners on, add it to `banners.json` and run `node banners/make.mjs <name>`; without one of its own it gets yena's.

## Settings

`node settings/settings.mjs` prints what differs from the rules in it, `--apply` changes it; both need `gh` signed in as Yena's account. The check of a repository becomes required once it has run there, so run it again after the first run of a new `ci.yml`.
