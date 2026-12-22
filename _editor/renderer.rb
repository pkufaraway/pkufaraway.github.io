$LOAD_PATH.unshift('/lib')
require 'kramdown'
require 'kramdown-parser-gfm'
require 'rouge'
require 'kramdown/converter/html'
require 'kramdown/converter/syntax_highlighter/rouge'
require 'kramdown/converter/math_engine/mathjax'

# The site's Jekyll::Converters::Markdown::KramdownParser options.
# Neither a draft nor its front matter may select a renderer or supply an ERB template.
OPTIONS = {
  auto_ids: true, toc_levels: '1..6', entity_output: 'as_char',
  smart_quotes: 'lsquo,rsquo,ldquo,rdquo', input: 'GFM', hard_wrap: false,
  guess_lang: true, footnote_nr: 1, show_warnings: false, gfm_quirks: 'paragraph_end',
  syntax_highlighter_opts: {default_lang: 'plaintext', guess_lang: true},
  template: '', math_engine: 'mathjax', syntax_highlighter: 'rouge', coderay: {},
  forbidden_inline_options: %w[template input math_engine math_engine_opts syntax_highlighter syntax_highlighter_opts]
}.freeze
-> { Kramdown::Document.new(File.read('/draft.md', encoding: 'UTF-8'), OPTIONS).to_html }
