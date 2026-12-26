// medium.js - Fetch and display latest Medium article
class MediumUI {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.cacheUrl = '/data/medium-cache.json'; // written by scripts/fetch-medium.js
        this.fallbackJsonUrl = '/data/medium-fallback.json';
        this.profileUrl = 'https://medium.com/@kartooner';
    }

    // For privacy: the article comes from a copy saved at build time
    // (scripts/fetch-medium.js), so a visit never calls a third-party proxy.
    async initialize() {
        const cached = await this.loadCache();
        if (cached) {
            this.render(cached);
            return;
        }
        try {
            await this.loadFallback();
        } catch (fallbackError) {
            this.renderCta();
        }
    }

    async loadCache() {
        try {
            const response = await fetch(this.cacheUrl, { cache: 'no-cache' });
            if (!response.ok) return null;
            const data = await response.json();
            return data.article ? this.toArticle(data.article) : null;
        } catch (error) {
            return null;
        }
    }

    toArticle(article) {
        return {
            title: article.title || 'Latest Article',
            link: article.link || this.profileUrl,
            excerpt: article.excerpt || '',
            categories: article.categories || [],
            date: article.date ? new Date(article.date) : new Date()
        };
    }

    async loadFallback() {
        const response = await fetch(this.fallbackJsonUrl, { cache: 'no-cache' });
        if (!response.ok) throw new Error('Fallback JSON missing');
        const data = await response.json();
        this.render(this.toArticle(data.article || data));
    }

    renderCta() {
        this.container.innerHTML = `
            <span class="writing-date"></span>
            <h3 class="writing-title"><a href="${this.profileUrl}" target="_blank" rel="noopener noreferrer">Read my latest articles on Medium</a></h3>
        `;
    }

    render(article) {
        const date = article.date instanceof Date ? article.date : new Date(article.date);
        const valid = !isNaN(date);
        const shown = valid ? date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '';

        // One row of a dated list: date, then title. The source chip sits beside it in the page
        this.container.innerHTML = `
            <time class="writing-date"${valid ? ` datetime="${date.toISOString().slice(0, 10)}"` : ''}>${shown}</time>
            <h3 class="writing-title"><a href="${this.safeUrl(article.link, this.profileUrl)}" target="_blank" rel="noopener noreferrer">${this.escapeHtml(article.title)}</a></h3>
        `;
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

// Initialize
new MediumUI('medium-container').initialize();
