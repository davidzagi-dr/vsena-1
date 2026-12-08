import {resolveDesktopGoogleBackend} from './offline-google-backend-config.mjs';

export function resolveGoogleBuildRecord(record) {
  if (record?.kind === 'default' && Object.keys(record).length === 1) {
    return {record:Object.freeze({kind:'default'}),backend:resolveDesktopGoogleBackend()};
  }
  if (record?.kind !== 'isolated' || record.policy?.integrationBuild !== true || !Array.isArray(record.policy.stagingOrigins)) {
    throw Error('Manjka veljavna konfiguracija povezave Supabase.');
  }
  const backend = resolveDesktopGoogleBackend(record.config,record.policy);
  return {
    backend,
    record:{
      kind:'isolated',
      config:{origin:backend.origin,publishableKey:backend.publishableKey},
      policy:{integrationBuild:true,stagingOrigins:[...record.policy.stagingOrigins]}
    }
  };
}

export function readGoogleBuildEnvironment(env) {
  const {KAMENZAGI_ISOLATED_ORIGIN:origin,KAMENZAGI_ISOLATED_PUBLIC_KEY:publishableKey,
    KAMENZAGI_ALLOWED_STAGING_ORIGIN:staging,KAMENZAGI_INTEGRATION_BUILD:enabled}=env;
  if (enabled === undefined && origin === undefined && publishableKey === undefined && staging === undefined) {
    return resolveGoogleBuildRecord({kind:'default'});
  }
  if (enabled !== '1' || !origin || !publishableKey || (staging!==undefined && staging!==origin)) {
    throw Error('Ločeni paket zahteva izrecno oznako, naslov in javni ključ Supabase.');
  }
  return resolveGoogleBuildRecord({
    kind:'isolated',config:{origin,publishableKey},
    policy:{integrationBuild:true,stagingOrigins:staging?[staging]:[]}
  });
}
