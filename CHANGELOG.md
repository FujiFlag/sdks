# Changelog

## @fujiflag/js 0.5.0

- Evaluate flags with targeting context, share concurrent reads and inspect evaluation details. Missing flags return the configured fallback and null metadata.
- Track experiment outcomes with opt-in attribution.
- Render surveys inline or as overlays. Page rules support exact URLs, prefixes and RE2 regular expressions.
- Import the standalone renderer from `@fujiflag/js/survey-renderer`.

## @fujiflag/react 0.5.0

- Use `FujiFlagProvider`, `useFlag`, `useFlags` and `useFlagEvaluation` in React client components.
- Update object fallbacks without starting another request. Clear stale data after provider errors and ignore late survey responses.
- Mount inline surveys with `FujiFlagSurveyHost` and reload them when the environment changes.
- Includes `@fujiflag/js` 0.5.x.
