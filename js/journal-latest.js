// journal-latest.js - Fetch and display latest journal entry
class JournalUI {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.journalRssUrl = '/journal-feed.xml';
        this.profileUrl = '/journal';
    }

    async initialize() {
        this.showLoading();

        try {
            const response = await fetch(this.journalRssUrl, { cache: 'no-cache' });
            if (!response.ok) throw new Error('Failed to fetch journal RSS');
            const text = await response.text();
            const entries = this.parseRss(text).slice(0, 1); // Get only the latest entry
            if (entries.length > 0) {
                this.render(entries[0]);
                return;
            }
        } catch (error) {
            this.renderCta();
        }
    }

    parseRss(text) {
        const parser = new DOMParser();
        const xml = parser.parseFromString(text, 'text/xml');
        const parseError = xml.querySelector('parsererror');
        if (parseError) throw new Error('RSS parse error');

        return Array.from(xml.querySelectorAll('item')).map(item => {
            const description = (item.querySelector('description') || {}).textContent || '';
            const content = (item.querySelector('content\\:encoded') || item.querySelector('description') || {}).textContent || '';

            // Extract plain text excerpt (remove HTML tags and CDATA)
            const textContent = content
                .replace(/<!\[CDATA\[/g, '')
                .replace(/\]\]>/g, '')
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
            const excerpt = textContent.substring(0, 200) + (textContent.length > 200 ? '...' : '');

            return {
                title: (item.querySelector('title') || {}).textContent || 'Untitled',
                link: (item.querySelector('link') || {}).textContent || this.profileUrl,
                excerpt: description || excerpt,
                date: new Date(((item.querySelector('pubDate') || {}).textContent) || Date.now())
            };
        });
    }

    showLoading() {
        this.container.innerHTML = `
            <div class="article-loading" role="status" aria-label="Loading latest journal entry">
                <div class="spinner" aria-hidden="true">
                    <div class="double-bounce1"></div>
                    <div class="double-bounce2"></div>
                </div>
            </div>`;
    }

    renderCta() {
        this.container.innerHTML = `
            <span class="writing-date"></span>
            <h3 class="writing-title"><a href="${this.profileUrl}" rel="noopener noreferrer">Read my journal</a></h3>
        `;
    }

    render(entry) {
        const date = entry.date instanceof Date ? entry.date : new Date(entry.date);
        const valid = !isNaN(date);
        const shown = valid ? date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '';

        // One row of a dated list: date, then title. The source chip sits beside it in the page
        this.container.innerHTML = `
            <time class="writing-date"${valid ? ` datetime="${date.toISOString().slice(0, 10)}"` : ''}>${shown}</time>
            <h3 class="writing-title"><a href="${entry.link}" rel="noopener noreferrer">${this.escapeHtml(entry.title)}</a></h3>
        `;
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
new JournalUI('journal-container').initialize();
