#!/bin/zsh -f
# 使用终端的隐藏输入，密钥不会出现在命令行参数或历史记录中。
set -eu
umask 077
cd "${0:A:h}/.."
if [[ ! -t 0 ]]; then
  print -u2 '请在本机终端中打开此脚本。'
  exit 1
fi
print 'SocialCrawl 达人搜索 · 本机配置'
print '在 SocialCrawl 的 Dashboard → API Keys → Create Key 创建密钥。'
if [[ -e .env.socialcrawl ]]; then
  read -r 'answer?已存在本机配置，要替换密钥吗？输入 y 确认，回车退出。'
  [[ "$answer" == y ]] || exit 0
fi
read -rs 'secret?请粘贴 API Key 并回车，输入时屏幕不会显示字符。'
print
if [[ ! "$secret" =~ '^sc_[a-zA-Z0-9_-]{43}$' ]]; then
  print -u2 '密钥格式不正确，未写入。请复制完整的 SocialCrawl API Key。'
  exit 1
fi
temp=$(mktemp .env.socialcrawl.XXXXXXXX)
trap 'rm -f -- "$temp"' EXIT
print -r -- "SOCIALCRAWL_API_KEY=$secret" > "$temp"
unset secret
mv -f -- "$temp" .env.socialcrawl
print '已保存。回到达人合作页，点击「重新检查」，再点击「搜索匹配达人」。'
print '若已经设置同名环境变量或 .env 配置，服务会优先使用该值。'
