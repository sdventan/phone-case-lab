// s3.js: Makes sure there is one shared Amazon S3 client connection for the whole app
import 'dotenv/config';
import { S3Client } from '@aws-sdk/client-s3';

// SERVICES_REGION is set on AWS, where Lambda runs in a different region from the designs bucket
export const s3 = new S3Client({ region: process.env.SERVICES_REGION ?? process.env.AWS_REGION });
export const BUCKET = process.env.S3_BUCKET_NAME;