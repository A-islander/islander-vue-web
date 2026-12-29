# island-web

## Project setup
```
npm install
```

### Compiles and hot-reloads for development
```
npm run serve
```

### Compiles and minifies for production
```
npm run build
```

### Customize configuration
See [Configuration Reference](https://cli.vuejs.org/config/).

## 海浪之歌与岛民岛

从海浪之歌进入探索，沿栈桥走过招牌进入微缩场景，向外走自动恢复南港。步行时保留同一 iframe 和角色。游览与开发样岛隔离，不能建造。舞台更新先在同级 islander-bar-three 运行 npm run build:web，然后在本仓运行 node ops/sync-song-bar.mjs 和 npm run build。酒吧舞台、南港兼容入口和版本文件一起交付。

本地使用 npm run serve -- --port 8185，打开 /?preview=1#/bar。已配置 CHROME 的工作区可用 node ops/check-island-trip.mjs 'http://localhost:8185/?preview=1#/bar' 复查往返，加 --touch 模拟手机输入。测试使用独立浏览器上下文，无需真实订单。
