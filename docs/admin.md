# 管理画面

## 概要

管理者がメンバーの追加・編集・無効化・招待リンク管理、および週報テンプレートの設定を行うページ群。
設定ページ (`/settings`) 内のリンクから `/admin/members` にアクセスできる（管理者のみ表示）。
管理画面はタブバーの外側にあり、専用レイアウト（`AdminLayout`。900px 以上はサイドバー、未満は iOS 風）で表示する。

## 機能（メンバー管理）

### メンバー一覧

- 全メンバーをデータテーブル形式で一覧表示（640px 未満では 1 メンバー 1 カードの縦並びに切り替え、操作ボタンを折り返して全て表示）
- 列構成: 名前（無効バッジ含む）、ロール、LINE 連携状態、アクション
- 無効化されたメンバーは行をグレーアウト表示 + 名前セルに「無効」バッジ
- アクティブなメンバーは編集・招待リンク・再招待・無効化、無効化されたメンバーは「有効に戻す」のみを表示

### メンバー追加

- 「メンバー追加」ボタンからダイアログを開く
- 入力項目: 名前（必須）、ロール（メンバー / 管理者、デフォルト: メンバー）、奉仕の役割（複数選択チェックボックス）
- 奉仕の役割: 司会 / 奏楽 / 説教 / 受付 から複数選択可能（`SERVICE_ROLES` 定数）
- 招待トークンは自動生成（`crypto.randomUUID()`）

### メンバー編集

- 各行の「編集」ボタンからダイアログを開く
- 名前・ロール・奉仕の役割を変更可能

### メンバー無効化（ソフトデリート）

- 各行の「無効化」ボタン（確認ダイアログあり）
- `is_active = 0` に更新（物理削除ではない）
- 自分自身は無効化できない
- 無効化されたメンバーは LINE 連携状態バッジも非表示になる
- 「有効に戻す」（確認ダイアログあり）で `is_active = 1` に戻せる。LINE 連携は無効化前のまま。無効化前に送った招待リンクやログイン中だったセッションが再び使えないよう、招待トークンを再発行する（連携済みのメンバーはログインし直す）

### 再招待

- LINE 連携済みメンバーの「再招待」ボタン（確認ダイアログあり。UI 側で `lineUserId` がある、自分以外の行にのみ表示）
- `line_user_id` を NULL にリセット、新しい招待トークンを発行、`invite_used = 0` にリセット
- ログイン中のセッションも使えなくなり、同じ LINE アカウントで登録し直しても復活しない（[auth.md](./auth.md) のセッション管理を参照）
- 自分自身は再招待できない（実行した時点で自分のセッションも切れ、管理画面に戻れなくなるため）
- 用途: 誤って他人のリンクでログインした場合の復旧、端末を紛失した場合のログイン停止
- API 自体は現在の連携状態を問わず実行可能（未連携メンバーに対して呼んでも同じ結果になるだけで、連携済みかどうかのサーバー側チェックはない）

### 招待リンクコピー

- 未使用の招待トークンを持つメンバーに「招待リンク」ボタンを表示
- クリップボードに `{origin}/api/invite/{token}` をコピー。本人との個別トークで送り、グループには貼らない（[auth.md](./auth.md) の招待リンク方式を参照）

## 機能（週報テンプレート設定）

`/admin/bulletin-template`（管理者のみ）。画面・API・保存時の処理は [bulletin.md](./bulletin.md)（§7〜§9）を参照。

## 認可

- API レベル: `authMiddleware` → `adminMiddleware` の2段階
  - `authMiddleware`: セッション検証（未認証なら 401）
  - `adminMiddleware`: ロール検証（member なら 403）
- UI レベル: `useAuth()` で取得したユーザーのロールが admin でない場合、`/` にリダイレクト

## API エンドポイント

| メソッド | パス | 説明 | 実装 |
|---------|------|------|------|
| GET | `/api/admin/members` | 全メンバー一覧を取得 | ✅ |
| POST | `/api/admin/members` | メンバーを新規作成 | ✅ |
| PUT | `/api/admin/members/:id` | メンバー情報を更新 | ✅ |
| DELETE | `/api/admin/members/:id` | メンバーを無効化 | ✅ |
| POST | `/api/admin/members/:id/reactivate` | 無効化したメンバーを有効に戻す（更新後のメンバーを返す） | ✅ |
| POST | `/api/admin/members/:id/reinvite` | LINE 連携解除 + 新トークン発行 | ✅ |

### レスポンス形式（メンバー）

```json
{
  "id": 1,
  "name": "山田太郎",
  "role": "member",
  "serviceRoles": ["司会", "奏楽"],
  "lineUserId": "U1234" | null,
  "inviteToken": "uuid-string",
  "inviteUsed": true,
  "isActive": true,
  "createdAt": "2025-01-01 00:00:00",
  "updatedAt": "2025-01-01 00:00:00"
}
```

### エラーレスポンス

| ステータス | 条件 |
|-----------|------|
| 400 | 名前が未入力、不正なロール値、不正な奉仕役割値、自分自身の無効化・再招待 |
| 401 | 未認証 |
| 403 | 管理者以外 |
| 404 | 指定 ID のメンバーが存在しない |

## 実装ファイル

| ファイル | 役割 |
|---------|------|
| `server/middleware/admin.ts` | 管理者ロール検証ミドルウェア |
| `server/routes/admin.ts` | 管理 API エンドポイント（6ルート） |
| `server/routes/members.ts` | アクティブメンバー一覧 API（`GET /api/members`、認証済み全員） |
| `server/routes/invite.ts` | 招待トークン検証・招待リンクの実処理（「招待リンクコピー」で生成する URL の消費側） |
| `server/routes/bulletinTemplate.ts` | 週報テンプレート API（GET/PUT/DELETE、バリデーション・サニタイズ・旧キー移行） |
| `server/routes/bulletinTemplateDefaults.ts` | デフォルトテンプレート定義 |
| `src/store/AuthContext.tsx` | 認証コンテキスト（`useAuth()` フック） |
| `src/components/AdminLayout/AdminLayout.tsx` | 管理者専用レイアウト（900px 以上でサイドバー + 管理者ロールガード） |
| `src/components/MemberLayout/MemberLayout.tsx` | メンバー向けレイアウト（TabBar を内包） |
| `src/components/ConfirmDialog/ConfirmDialog.tsx` | 確認ダイアログ（Kobalte Dialog ベース、非同期確認対応） |
| `src/components/Toast/` | トースト通知（`showToast()` 命令型 API） |
| `src/pages/Management/Management.tsx` | メンバー管理 UI（データテーブル・CRUD） |
| `src/pages/Management/Management.module.css` | メンバー管理スタイル |
| `src/pages/BulletinTemplate/BulletinTemplate.tsx` | 週報テンプレート設定 UI（セクション一覧・目次・保存/リセット） |
| `src/pages/BulletinTemplate/components/SectionCard.tsx` | セクション種別ごとのテンプレート編集 UI ディスパッチャ |
| `src/pages/BulletinTemplate/hooks/useTemplateEditor.ts` | テンプレート編集状態管理（dirty 判定・保存・リセット） |

## ルーティング

`/admin` プレフィックスのルートは `AdminLayout` 内にネストされ、`AdminLayout` が管理者ロールを検証する。非管理者は `/` へリダイレクトする。

| パス | コンポーネント | 説明 |
|------|--------------|------|
| `/admin` | リダイレクト | `/admin/members` へ自動転送 |
| `/admin/members` | `Management` | メンバー管理（lazy load） |
| `/admin/bulletin-template` | `BulletinTemplate` | 週報テンプレート設定（lazy load） |
