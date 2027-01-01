/** `node server/legacy/report.ts`: devices per version of the site. Only reads, even while the server runs. */
import { DatabaseSync } from 'node:sqlite';
import { readSettings } from '../config.ts';
import { report } from './clients.ts';
import { translateVariables } from './env.ts';

const db = new DatabaseSync(readSettings(translateVariables(process.env, () => {})).database, { readOnly: true });
console.log(report(db));
db.close();
