import dotenv from 'dotenv';
import express from 'express';
import { createApiRouter } from '../server/routes';

dotenv.config();

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

const apiRouter = createApiRouter();
app.use('/api', apiRouter);
app.use('/', apiRouter);

export default app;
