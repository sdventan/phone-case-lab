// check-s3.js: Confirms that Node can write, read, and delete a file in the S3 design bucket
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { s3, BUCKET } from '../src/s3.js';

const key = `designs/_check/check-${Date.now()}.txt`;

// Write a small text file
await s3.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: 'Hello from check-s3!',
    ContentType: 'text/plain'
}));

console.log('Uploaded:', key);

// Read the written text file
const result = await s3.send(new GetObjectCommand({
    Bucket: BUCKET,
    Key: key
}));

const text = await result.Body.transformToString();

console.log('Read back:', text);

// Delete the written text file
await s3.send(new DeleteObjectCommand({
    Bucket: BUCKET,
    Key: key
}));

console.log('Deleted:', key);