export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NODE_ENV === 'production' && (process.env.SESSION_SECRET || '').length < 32) {
      console.error('FATAL: SESSION_SECRET must be set to a random string of at least 32 characters (generate one with: openssl rand -hex 32).');
      process.exit(1);
    }
    if (!process.env.APP_PASSWORD) console.warn('WARNING: APP_PASSWORD is not set – nobody can log in until it is (or a super-admin password was already saved in the UI).');
    const { startIpWatcher } = await import('./instrumentation-node');
    startIpWatcher();
  }
}
