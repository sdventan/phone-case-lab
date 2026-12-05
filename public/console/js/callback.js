// callback.js: Finishes signing in after Cognito sends the browser back
import { finishSignIn } from './console.js';

finishSignIn().catch((err) => {
    document.querySelector('h1').textContent = 'We Couldn\'t Sign You In';
    document.querySelector('#status').textContent = err.message;
    document.querySelector('#loader').hidden = true;
    document.querySelector('#try-again').hidden = false;
});
