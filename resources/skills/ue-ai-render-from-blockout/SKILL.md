---
name: ue-ai-render-from-blockout
description: Turns a greybox blockout into an AI-painted concept image by framing the shot, capturing the viewport and feeding that capture to generate_image as a reference. What comes back is a new picture, not the actual scene rendered. Use when the user asks for concept art, key art, a mood board, a look-dev image or a client-facing 效果图 of what was just blocked out, or says things like "白盒出个概念图"、"用 AI 把这个布局画成成品"、"照着这个场景出张效果图". Do not use for Movie Render Queue, sequence or movie output, in-engine rendering, plain screenshots, or any request where the user expects the real scene rendered. When the wording is ambiguous, such as 把这个场景渲染成成品, ask which one is wanted before generating anything.
---

# 用 AI 给白盒上色

## 先确认：要的是 AI 图，还是引擎渲染？

提问的人说「渲染」时，可能指两件完全不同的事，两者不能互相替代：

| 他们想要 | 信号词 | 用本技能？ |
|---|---|---|
| AI 绘制的图片 | 概念图、效果图、氛围图、给客户看的图、参考图、看看做出来什么感觉 | 是 |
| 引擎渲染真实场景 | 出片、出序列、Movie Render Queue、MRQ、出视频、渲染队列、带 Alpha、EXR、交付给合成 | 否 |

**有歧义就问。** 多问一句几乎没有成本；而把 AI 图交给想要成片的人，对方要花时间才发现它没法用。

提问时要说清两者的区别，因为多数人不点破就想不到：AI 图是**重新绘制**的。它与构图和大致布局一致，但图里没有任何内容对应项目中的资产。它不能用于合成，不能换分辨率重新渲染，不能从中拆出某个 pass，下一张图也不会和这一张完全一致。

### 如果他们要真实渲染

用 `sequence_render`，它通过 Movie Render Queue 渲染 Level Sequence。不要用 AI 图代替，也不要用 `ue_run_python_script` 临时拼一个渲染脚本：一个只能跑一半、却报告成功的 MRQ 脚本，比没有脚本更糟。

MRQ 渲染的是 sequence，不是视口。如果这个镜头还没有 sequence，先建一个（`sequence_camera_keys` 会创建 sequence、相机和镜头切换；静帧就是只有一帧的范围），运行 `sequence_audit`，再渲染。步骤见 `ue-sequencer` 技能。

## 流程

取景 → 截图 → 生成 → 查看。每次都按这四步、这个顺序。

```
ue_focus_viewport  names: ["SM_Blockout_Hall"]
ue_screenshot                     → note the returned path
generate_image     prompt: "...", reference_images: ["<that path>"]
```

截图决定构图。prompt 负责截图表达不了的一切：材质、光照、时间、天气、镜头、氛围、风格。

## 先取景

视口显示的是编辑器相机恰好对着的地方，所以不取景就截图，多半拍到没人要的东西。`ue_focus_viewport` 接收 `names`（World Outliner 中的 label），并对这些 actor 取景。

截图之前，先看 focus 的返回值：`aim.on_target: false` 表示相机没有真正对准目标，`transition_settled: false` 表示相机还在移动，`occluded_by` 表示中间有东西挡着。先修正取景，再截图。

要拍大型物体的某一部分，传 `region: "bottom" | "middle" | "top"`，不要自己去算相机坐标。

## prompt 描述成品，不描述白盒

描述图片**最终应该成为**什么样，并明确要求保留用户想保留的相机、布局和轮廓。不要把「灰色无贴图的方块」写成目标外观。
通用的 prompt 写法、参考图角色和输出检查，参见 `image-generation` 技能。

- ✓ `weathered limestone hall, warm afternoon sun through high windows, volumetric dust, wide lens, architectural photography`
- ✗ `a grey box room with some grey box pillars, make it look nice`

中文或英文都可以。保留用户要求的原话、数量和约束；用户的要求已经很具体时，不要再添加创意要求。

## 在 prompt 里写明光照

只有场景曝光被锁定时，截图的亮度才可作为基准——截图结果里的 `exposure` 行会说明是否锁定。无论哪种情况，都要**在 prompt 里写明想要的光照**，不要让参考图决定：白盒通常用的是模板自带的光照。无论如何，截图中的构图、布局、材质颜色和阴影方向都是可信的。

## 先出一张

每次调用都消耗用户自己的 API 额度，`count` 会让费用成倍增加。先生成一张，看过再决定。生成一批之前先问用户。

用户同意迭代时，把他喜欢的那张图作为参考，只描述要改的部分，并重复相机、布局、主体这些不变项。如果同时提供白盒截图，要标明每张参考图的角色。seed 不保证一致性；当前的 OpenAI/GPT 和 Gemini 适配器不会发送它。重试未获批准时，先通过 `ask_user` 询问再花费额度；用户明确要求重做，就等于已经授权这次重试。

## 看返回的图，再说你看到了什么

图片会直接返回给你。看完后用一两句具体的话描述：画面里有什么，是否和白盒一致，哪里不对。工具结果里的 `success` 只表示调用成功，不表示图是对的——不能只凭这个字段就报告渲染完成。

如果渲染结果丢了白盒的布局，说明参考图没有起作用：检查 `reference_images` 里是否确实是截图路径，以及截图里是否真的拍到了主体。

相机、布局、物体数量是否和截图一致，由你来检查；图好不好看由用户判断，不要替他打分。

这个流程不会改动项目：`ue_focus_viewport` 会移动用户的编辑器相机（要告诉用户，这会占用他的视角），只有导入图片时才会产生资产。除此之外没有需要排查的影响范围。

## 多个角度

对每个要求的角度重复取景 → 截图 → 生成，并保持相同的材质、光照和风格描述。所选集成支持多张参考图时，同时带上已认可的图（用于外观）和新截图（用于相机/布局），并标明两者角色。用眼睛检查一致性；不要承诺共用 seed 就能锁定设计。

## 交付图片

每张生成的图都会保存到资产库的 AIGC/图片 下，绝对路径在结果里返回。要把图放进 Unreal 项目（作为参考板、贴图或 decal 来源），把这个路径交给 `ue_content_import`。不要用 shell 命令去找文件，路径已经在结果里了。

## 失败处理

- **没有配置图像模型** — 错误信息会指出具体的修复位置（preferences → AI → model source）。转告用户；不要换别的 model id 试，也不要重试。
- **模型拒绝参考图** — 有些图像模型只支持文生图。如实告知，并提供两个选择：纯文本生成，或换一个模型；不要悄悄丢掉参考图。
- **参考图路径被拒** — 工具需要绝对路径。直接使用 `ue_screenshot` 返回的 `path`，不要自己重新拼。
- **截图为空或全黑** — 相机没有对准主体，或者 actor 在编辑器里被隐藏。这是取景问题，不是生成问题。重新取景、重新截图，再花下一次生成。

## 没有场景时

`generate_image` 可以单独用于纯文生图——概念图、贴图、氛围板、UI 草图。不需要引擎连接，不需要截图，不需要参考图。本技能其余部分不适用。
