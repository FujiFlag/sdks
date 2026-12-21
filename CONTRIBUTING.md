# Contributing to the FujiFlag SDKs

Use Node.js 24 and npm 11. Keep the two SDK directories beside each other. React uses the local JavaScript build during development. Published React releases depend on the compatible npm version.

## Run checks

From the repository root, run the following commands in order.

```sh
for sdk in fujiflag-js fujiflag-react; do
  (
    cd "$sdk" &&
    npm ci &&
    npm run type-check &&
    npm run test:type-check &&
    npm run coverage &&
    npm run build &&
    npm pack --dry-run
  ) || exit 1
done
```

Keep transport, caching, targeting and survey behavior in JavaScript. Keep React lifecycle and component behavior in React. Add a regression test for a bug fix. For a public API change, update exported types, README examples and compatibility tests together. Use fake keys and mocked requests. Keep credentials, customer data, generated builds and local logs out of pull requests.

Include the problem, the change, any migration steps and the checks you ran in your pull request. For security reports, use private vulnerability reporting in GitHub when available. Never post credentials or private customer details in issues.

## Release setup for maintainers

The release workflow targets the public repository `FujiFlag/sdks`. Keep both SDK directories, the smoke test and the workflow at their existing paths. Protect release tags and restrict the GitHub environment `npm` to release tags and trusted maintainers.

Configure a [trusted publisher](https://docs.npmjs.com/trusted-publishers/) for each package using GitHub organization `FujiFlag`, repository `sdks`, workflow `sdk-release.yml` and environment `npm`. Leave both direct publishing and dist-tag management unchecked. The staging job uses GitHub OIDC and needs no stored npm token.

Set up each connection close to its first release. npm requires a successful first publish within two days of configuration. Recreate expired connections before tagging.

## Publish a stable release

1. Update the package version and lockfile. Add a section to CHANGELOG.md headed `## @fujiflag/js X.Y.Z` or `## @fujiflag/react X.Y.Z`. Update the React dependency range and lockfile when it needs a newer JavaScript API.
2. Merge the reviewed change to main. Tag that commit with `sdk-js-vX.Y.Z` or `sdk-react-vX.Y.Z` and push just that tag. Release JavaScript first and wait for it to appear on npm before tagging React.
3. The checks install both tarballs on Node.js 22 and 24 with React 18 and 19. Approve the GitHub environment deployment if prompted. The stage job submits the tested tarball for the tagged package.
4. Open Staged Packages on npm, review the version, publisher, contents and SHA-1 against the workflow summary, then approve with 2FA. Reject unexpected packages. See [npm staged publishing](https://docs.npmjs.com/staged-publishing/).
5. The verify job waits up to 30 minutes for the public version. Only matching package names, versions and SHA-512 integrity values unlock the GitHub Release. Check the release notes and npm provenance.

If approval or registry propagation takes longer, select **Re-run failed jobs** in GitHub Actions once the version is public. This resumes verification without repeating the successful stage job. Investigate any checksum mismatch before proceeding. A version already public at staging time goes straight to verification.
