import 'reflect-metadata';
import { startApi } from './bootstrap.js';

await startApi(process.env, process.stderr);
