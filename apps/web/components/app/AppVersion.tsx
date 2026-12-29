/** The version running (root package.json) and the build (the commit GitLab built; "dev" locally), bottom right of the page. */
export function AppVersion() {
  const version = process.env.NEXT_PUBLIC_APP_VERSION;
  const build = process.env.NEXT_PUBLIC_APP_BUILD;
  if (!version) return null;
  return (
    <p className={build === 'dev' ? 'app-version is-dev' : 'app-version'} title={`COpresentation ${version}, build ${build}`}>
      v{version}
      {build && <span> · {build}</span>}
    </p>
  );
}
