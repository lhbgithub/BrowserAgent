# 图标文件说明

## 需要的图标文件

请将以下图标文件放在 `public/` 目录下：

1. `icon.ico` - Windows 应用图标 (256x256 像素)
2. `icon.png` - 应用图标 PNG 格式 (256x256 像素)

## 制作图标

可以使用以下方法制作图标：

1. 使用在线工具如 https://icoconvert.com/
2. 使用 ImageMagick 命令：
   ```bash
   convert icon.png -resize 256x256 icon.ico
   ```

## 图标要求

- 尺寸: 256x256 像素
- 格式: ICO (用于 Windows 安装包) 和 PNG (用于应用)
- 内容: 建议使用简洁的设计，代表浏览器或 AI 概念

## 临时解决方案

如果没有图标文件，electron-builder 会使用默认图标。
可以在打包前准备好图标文件再进行打包。