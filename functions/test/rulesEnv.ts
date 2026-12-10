import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';

export const OWNER = 'owner-test-uid';
export const OTHER = 'someone-else-uid';

/** Loads a rules template from rules/ with the test owner uid filled in. */
function rules(name: string): string {
  const path = new URL(`../../rules/${name}`, import.meta.url);
  return readFileSync(path, 'utf8').replaceAll('__OWNER_UID__', OWNER);
}

export function startRulesEnv(projectId: string): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId,
    firestore: { rules: rules('firestore.rules'), host: '127.0.0.1', port: 8080 },
    storage: { rules: rules('storage.rules'), host: '127.0.0.1', port: 9199 },
  });
}
