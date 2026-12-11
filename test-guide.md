# TimeKeeper v11 テスト手順（LAP1大表示＋現場計算＋iPad半分画面）

## 自動テスト（全通過）
- test-lap1big-fieldcalc.cjs: 41件（LAP1大表示の切替・計測継続・ボタン動作、現場計算）
- test-bundle-panel.cjs: 21件 / test-bundle-lap2.cjs: 47件 / test-bundle-layout-schedule.cjs: 65件
- test-bundle-offline.cjs: 14件 / test-splitview.cjs: 37件

## 実機確認（iPhone）
1. アプリを開き直し、表示が「v13+GPS・LAP2 v11」か確認。
2. SWタブでスタート→ラップを1回記録する。
3. SWアイコン（左上）をダブルタップ → LAP1大表示になること。現在のラップが大きく、合計がその下に出ること。計測が止まらず続くこと。
4. 大表示の下のボタン（ラップ／停止・再開／リセット）が片手で押しやすいこと。LAP2やGPSの表示が出ていないこと。
5. もう一度SWアイコンをダブルタップ → 通常SWに戻ること。記録したラップが残っていること。
6. CALCアイコンのダブルタップで現場計算（ペース・ゴール予測・関門逆算）が従来どおり開くこと。
7. CD/TMの表示・定時ドラムロール・パネル開閉が従来どおりであること。
