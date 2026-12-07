/** A page shaped like a blog post: site nav (with unclosed <li>), a wrapper
 * with author/date, the prose container, and scripts. */
export const ARTICLE_PAGE = `<!DOCTYPE html>
<html>
  <head><title>页面标题</title><style>.a{color:red}</style></head>
  <body>
    <header class="site-header"><a href="/">主页</a></header>
    <div class="sidebar">
      <ul>
        <li class="nav-item"><a href="/tabs/categories/">分类</a>
        <li class="nav-item"><a href="/tabs/tags/">标签</a>
        <li class="nav-item"><a href="/tabs/archive/">归档</a>
      </ul>
    </div>
    <div class="post">
      <div class="post-meta">由 某人 发布于 12-05</div>
      <div class="post-content">
        <h1>测试文章标题</h1>
        <p>第一段正文，足够长以至于能被识别为正文内容而不是导航链接。这里再补一些字来拉长文本长度。</p>
        <p>第二段正文，包含一个<a href="/2026/10/next/">相对链接</a>和一张图片。</p>
        <img src="/assets/images/demo.png" alt="示例图" />
        <p>第三段正文，包含一个<a href="https://example.com/abs">绝对链接</a>。</p>
        <div class="language-swift highlighter-rouge"><div class="highlight"><code><table class="rouge-table"><tbody><tr><td class="rouge-gutter gl"><pre class="lineno">1
2
</pre><td class="rouge-code"><pre><span class="nf">init</span><span class="p">(</span><span class="nv">view</span><span class="p">:</span> <span class="kt">NSView</span><span class="p">)</span> <span class="p">{</span>
  <span class="n">documentView</span><span class="o">.</span><span class="nf">addSubview</span><span class="p">(</span><span class="n">view</span><span class="p">)</span>
<span class="p">}</span>
</pre></table></code></div></div>
        <script>console.log("noise")</script>
      </div>
    </div>
    <footer class="site-footer"><a href="/about">关于</a></footer>
  </body>
</html>`;
