// motion.js: Fades sections in once as they scroll into view (elements with class "reveal")
// The CSS hides .reveal elements only after this script adds "motion-ready", so the page still shows everything if the script fails

const reveals = document.querySelectorAll('.reveal');

if (reveals.length > 0 && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (entry.isIntersecting) {
                entry.target.classList.add('is-visible');
                // Each element reveals once, then is no longer watched
                observer.unobserve(entry.target);
            }
        }
    }, { rootMargin: '0px 0px -10% 0px' });

    document.documentElement.classList.add('motion-ready');

    for (const element of reveals) {
        observer.observe(element);
    }
}
