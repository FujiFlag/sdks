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

1. Confirm publish rights for the npm scope `@fujiflag`. For a package without npm settings yet, make the first public release from a clean, tested checkout with an authorized npm account and two-factor authentication. Run `npm publish --access public` inside the package directory, JavaScript first. Skip packages already published at that version.
2. In each package's npm settings add a GitHub Actions trusted publisher. Use organization `FujiFlag`, repository `sdks`, workflow filename `sdk-release.yml` and environment `npm`. Enable direct publishing. Configure this when ready to validate it with a new release. See [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for activation deadlines.
3. Use GitHub-hosted runners and OpenID Connect. The publish job needs no stored npm token. After successful validation, disable traditional token publishing for each package.

## Publish a stable release

Add a section to CHANGELOG.md headed `## @fujiflag/js X.Y.Z` or `## @fujiflag/react X.Y.Z`. Update the package version and lockfile in a reviewed change. When React needs a newer JS API, update its dependency range and local lockfile. Merge to main and tag the reviewed commit using `sdk-js-vX.Y.Z` or `sdk-react-vX.Y.Z`. Push only that release tag. Release JS first and wait until it is available on npm before tagging React.

The checks install both tarballs on Node.js 22 and 24 with React 18 and 19. The publish job uses the tested tarball matching the tag. Approve the environment deployment if prompted. Verify the public package version and provenance on npm before announcing the release.

The workflow creates a GitHub Release only after the public npm integrity matches the tested tarball. For the first publication, run `npm pack` after building and publish that exact tarball with `npm publish ./<filename>.tgz --access public`. Tag the same commit. A matching existing package skips publishing. If the bytes differ, the workflow stops for investigation.
