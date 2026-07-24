const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.static(__dirname));

const requiredEnv = [
  'AWS_REGION',
  'AWS_S3_BUCKET',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY'
];

const missingEnv = requiredEnv.filter((key) => !process.env[key]);

const s3Client = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
  }
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.post('/upload-url', async (req, res) => {
  if (missingEnv.length > 0) {
    return res.status(500).json({
      error: 'Missing AWS environment variables.',
      required: requiredEnv,
      message: 'Copy .env.example to .env and fill in your AWS credentials.'
    });
  }

  try {
    const fileName = req.body.fileName || 'upload-file';
    const contentType = req.body.contentType || 'application/octet-stream';
    const key = `${Date.now()}-${fileName.replace(/\s+/g, '-')}`;

    const command = new PutObjectCommand({
      Bucket: process.env.AWS_S3_BUCKET,
      Key: key,
      ContentType: contentType
    });

    const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 300 });

    res.json({
      uploadUrl,
      key,
      bucket: process.env.AWS_S3_BUCKET
    });
  } catch (error) {
    console.error('Upload URL generation failed:', error);
    res.status(500).json({ error: 'Unable to create signed upload URL' });
  }
});

app.listen(port, () => {
  console.log(`AWS Cloud File Upload App running on http://localhost:${port}`);
});
