// For speed: my recent movies, read from a file cached at build time, so the
// page never waits on Letterboxd.
class ReviewsUI {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.cacheUrl = '/data/letterboxd-cache.json';
        this.profileUrl = 'https://letterboxd.com/kartooner/';
    }

    async initialize() {
        try {
            const response = await fetch(this.cacheUrl);
            if (!response.ok) throw new Error('Cache not found');
            const data = await response.json();
            const movies = Array.isArray(data.movies) ? data.movies : [];
            if (movies.length > 0) {
                this.render(movies.slice(0, 4));
            } else {
                this.renderCta();
            }
        } catch (error) {
            this.renderCta();
        }
    }

    renderCta() {
        this.container.innerHTML = `
            <p class="reviews-cta"><a href="${this.profileUrl}" target="_blank" rel="noopener">See what I've been watching on Letterboxd</a></p>
        `;
    }

    // Hand-drawn stars: three slightly different pen stars, so a row of them
    // doesn't look stamped. A half star fills the left half and keeps a faint
    // outline of the rest. The rating is read out once, from the label.
    stars(rating) {
        const value = Number(rating);
        if (!value) return '';
        const shapes = [
            ['M12 1.7 L14.5 9.1 L22.1 9.4 L16.5 14.2 L18.1 21.4 L12 17.6 L5.7 20.9 L7.7 14.3 L1.5 8.8 L9.4 8.9 Z', 'M12 1.7 L9.4 8.9 L1.5 8.8 L7.7 14.3 L5.7 20.9 L12 17.6 Z'],
            ['M12 2.7 L14.6 9.0 L22.1 9.5 L16.3 14.4 L18.3 20.6 L12 17.5 L6.0 22.0 L7.7 14.1 L2.5 9.2 L9.0 9.1 Z', 'M12 2.7 L9.0 9.1 L2.5 9.2 L7.7 14.1 L6.0 22.0 L12 17.5 Z'],
            ['M12 1.5 L14.3 9.3 L22.6 9.6 L16.4 14.1 L18.2 21.6 L12 17.3 L5.9 21.4 L7.5 14.0 L1.3 9.3 L9.3 9.3 Z', 'M12 1.5 L9.3 9.3 L1.3 9.3 L7.5 14.0 L5.9 21.4 L12 17.3 Z']
        ];
        const whole = Math.floor(value);
        const half = value - whole >= 0.5;
        let out = '';
        for (let i = 0; i < whole + (half ? 1 : 0); i++) {
            const [full, left] = shapes[i % shapes.length];
            out += i < whole
                ? `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${full}"/></svg>`
                : `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="star-rest" d="${full}"/><path d="${left}"/></svg>`;
        }
        const label = `${value} out of 5 stars`;
        return `<span class="review-stars" role="img" aria-label="${label}">${out}</span>`;
    }

    render(movies) {
        // Posters are optional extras, so skip them when the visitor has Data Saver on
        const showPosters = !(navigator.connection && navigator.connection.saveData);

        this.container.innerHTML = movies
            .map(movie => {
                const poster = showPosters && this.safeUrl(movie.imageUrl);
                return `
                <article class="review-card">
                    <a class="review-link" href="${this.safeUrl(movie.link, this.profileUrl)}" target="_blank" rel="noopener">
                        <span class="review-poster">${poster ? `<img src="${poster}" alt="" width="600" height="900" loading="lazy">` : ''}</span>
                        <h3 class="review-title">${this.escapeHtml(movie.title)}</h3>
                    </a>
                    ${movie.review ? `<p class="review-preview">${this.escapeHtml(movie.review)}</p>` : ''}
                    ${this.stars(movie.rating)}
                </article>`;
            })
            .join('');
    }

    // Only http(s) URLs make it into href/src, escaped
    safeUrl(url, fallback) {
        return /^https?:\/\//i.test(url || '') ? this.escapeHtml(url) : fallback;
    }

    escapeHtml(text) {
        if (typeof text !== 'string') return '';
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }
}

new ReviewsUI('reviews-container').initialize();
