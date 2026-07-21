import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import analyzeRouter from './src/routes/analyze.js';
import chatRouter from './src/routes/chat.js';
import docsRouter from './src/routes/docs.js';

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'codebase-xray-backend' });
});

app.use('/api/analyze', analyzeRouter);
app.use('/api/chat', chatRouter);
app.use('/api/docs', docsRouter);

// Central error handler
app.use((err, req, res, next) => {
  console.error('[server error]', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
});

app.listen(PORT, () => {
  console.log(`codebase-xray backend listening on http://localhost:${PORT}`);
});
