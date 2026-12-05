// auth.js: Checks that employee and admin requests come from a signed-in user in the right Cognito group (FR26, BR2, BR17)
import 'dotenv/config';
import { CognitoJwtVerifier } from 'aws-jwt-verify';

// Checks Cognito's signature, the expiry time, and that the token was made for our app client
const verifier = CognitoJwtVerifier.create({
    userPoolId: process.env.COGNITO_USER_POOL_ID,
    tokenUse: 'access',
    clientId: process.env.COGNITO_CLIENT_ID
});

// Returns middleware that lets a request through only if the user is in one of the allowed groups
// 401: not signed in or the token is not valid, 403: signed in but not allowed
export function requireStaff(allowedGroups) {
    return async (req, res, next) => {
        const [scheme, token] = (req.get('Authorization') ?? '').split(' ');

        if (scheme !== 'Bearer' || !token) {
            return res.status(401).json({ error: 'Sign-in is required.' });
        }

        let payload;

        try {
            payload = await verifier.verify(token);
        } catch {
            return res.status(401).json({ error: 'Your sign-in is not valid or has expired. Please sign in again.' });
        }

        const groups = payload['cognito:groups'] ?? [];

        if (!allowedGroups.some((group) => groups.includes(group))) {
            return res.status(403).json({ error: 'You do not have access to this page.' });
        }

        // The user ID goes into order_status_history.changed_by_user_id
        req.staff = {
            userId: payload.sub,
            username: payload.username,
            role: groups.includes('admin') ? 'admin' : 'employee'
        };

        next();
    };
}