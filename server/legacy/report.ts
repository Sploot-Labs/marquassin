/** `node server/legacy/report.ts`: devices per version of the site. Only reads, even while the server runs. */
import { DatabaseSync } from 'node:sqlite';
import { readSettings } from '../config.ts';
import { report } from './clients.ts';
import { translateVariables } from './env.ts';

translateVariables(process.env, () => {});
const db = new DatabaseSync(readSettings(process.env).database, { readOnly: true });
console.log(report(db));
db.close();
