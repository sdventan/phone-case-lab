// check-ses.js: Sends one test email to SES_FROM_EMAIL to confirm the SES setup works
import 'dotenv/config';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';

const from = process.env.SES_FROM_EMAIL;

if (!from) {
    console.error('Set SES_FROM_EMAIL in .env first.');
    process.exit(1);
}

const ses = new SESv2Client({ region: process.env.AWS_REGION });

try {
    const result = await ses.send(new SendEmailCommand({
        FromEmailAddress: from,
        Destination: { ToAddresses: [from] },
        Content: {
            Simple: {
                Subject: { Data: 'Phone Case Lab SES test', Charset: 'UTF-8' },
                Body: { Text: { Data: 'If you can read this, Amazon SES works.', Charset: 'UTF-8' } }
            }
        }
    }));

    console.log(`SES connection works. Message ID: ${result.MessageId}`);

} catch (err) {
    console.error(`SES test failed: ${err.name}: ${err.message}`);
    process.exit(1);
}