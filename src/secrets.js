// secrets.js: On AWS, loads the secret settings from SSM Parameter Store into process.env, once per cold start.
// Each parameter's last name part becomes the setting: /phone-case-lab/staging/DB_PASSWORD -> process.env.DB_PASSWORD.
// On your laptop SECRETS_PATH isn't set, so this does nothing and .env is used as before.
import { SSMClient, GetParametersByPathCommand } from '@aws-sdk/client-ssm';

export async function loadSecrets() {
    const path = process.env.SECRETS_PATH;

    if (!path) {
        return;
    }

    // Parameter Store lives in the same region as the Lambda function
    const ssm = new SSMClient({});
    let nextToken;

    do {
        const page = await ssm.send(new GetParametersByPathCommand({
            Path: path,
            WithDecryption: true,
            NextToken: nextToken
        }));

        for (const parameter of page.Parameters ?? []) {
            const name = parameter.Name.slice(parameter.Name.lastIndexOf('/') + 1);
            process.env[name] = parameter.Value;
        }

        nextToken = page.NextToken;
    } while (nextToken);
}
