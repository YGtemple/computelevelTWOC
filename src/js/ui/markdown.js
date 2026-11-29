/**
 * ui/markdown.js — 知识点简易 Markdown 渲染（转义在先，仅输出有限结构）。
 */
'use strict';

(function (global) {
  function attach(scope) {
    const { esc } = scope.deps;

    function renderMarkdown(text) {
      if (!text) return '';
      let html = esc.escapeHtml(text);
      html = html.replace(/```([\s\S]*?)```/g, (m, code) => `<pre><code>${code.trim()}</code></pre>`);
      html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
      html = html.replace(/(^\|.*\|\s*\n)(?:^\|.*\|\s*\n)+/gm, (block) => {
        const lines = block.trim().split('\n').filter(l => l.trim());
        const splitRow = (l) => l.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
        const sep = lines.findIndex(l => /^\|[\s:|-]+\|?$/.test(l.trim()));
        if (sep < 1) return block;
        const head = splitRow(lines[0]);
        const body = lines.slice(sep + 1)
          .map(r => `<tr>${splitRow(r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
        return `<table class="md-table"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
      });
      html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>').replace(/^### (.+)$/gm, '<h3>$1</h3>');
      html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
      html = html.replace(/(<li>.*<\/li>\n?)+/g, m => '<ul>' + m + '</ul>');
      html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');
      html = html.replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>');
      html = html.replace(/^---$/gm, '<hr>');
      html = html.replace(/\n\n/g, '</p><p>');
      html = '<p>' + html + '</p>'.replace(/<p><\/p>/g, '').replace(/<p>\s*<\/p>/g, '');
      return html;
    }

    scope.api.renderMarkdown = renderMarkdown;
  }

  global.CQ_UI_MARKDOWN = { attach };
})(window);
