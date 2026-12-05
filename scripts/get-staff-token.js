// get-staff-token.js: Signs in a test employee or admin with Cognito and prints the access token
import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { CognitoIdentityProviderClient, InitiateAuthCommand, RespondToAuthChallengeCommand } from '@aws-sdk/client-cognito-identity-provider';

const cognito = new CognitoIdentityProviderClient({ region: process.env.AWS_REGION });
const CLIENT_ID = process.env.COGNITO_CLIENT_ID;

// Questions go to stderr so that only the token goes to stdout and can be saved in a variable
const rl = createInterface({ input: process.stdin, output: process.stderr });

const email = await rl.question('Email: ');
const password = await rl.question('Password: ');

let response = await cognito.send(new InitiateAuthCommand({
    AuthFlow: 'USER_PASSWORD_AUTH',
    ClientId: CLIENT_ID,
    AuthParameters: { USERNAME: email, PASSWORD: password }
}));

// A user created in the console must choose a new password the first time they sign in
if (response.ChallengeName === 'NEW_PASSWORD_REQUIRED') {
    const newPassword = await rl.question('Choose a new password: ');

    response = await cognito.send(new RespondToAuthChallengeCommand({
        ChallengeName: 'NEW_PASSWORD_REQUIRED',
        ClientId: CLIENT_ID,
        Session: response.Session,
        ChallengeResponses: { USERNAME: email, NEW_PASSWORD: newPassword }
    }));
}

rl.close();

if (!response.AuthenticationResult) {
    console.error(`Sign-in needs another step: ${response.ChallengeName}`);
    process.exit(1);
}

console.log(response.AuthenticationResult.AccessToken);