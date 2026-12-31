export function embed(html) {
  return html.replace('</head>', '<style>body{padding:0}main{width:100%;max-width:none;box-shadow:none}header{padding-top:20px}h1{margin-top:10px;font-size:25px}.field{margin:11px 0}footer{padding-block:14px}</style></head>')
    .replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
}
