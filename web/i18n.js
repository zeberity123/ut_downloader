// The interface in English, Japanese, Korean and Chinese. English is the key; the other languages are
// looked up by it, so a string without a translation shows in English. The language follows the
// Windows display language unless a choice is saved in the preferences.
export const LANGUAGES = ['en', 'ja', 'ko', 'zh'];

const DICT = {
  ja: {
    // header and search
    'Look for a newer yt-dlp': '新しいyt-dlpを確認', 'Buy the maker a coffee on Ko-fi': 'Ko-fiで作者にコーヒーをおごる', 'Support': '応援する',
    'Theme: light, dark, 1 or 2': 'テーマ：ライト・ダーク・1・2', 'Download workspace': 'ダウンロード画面',
    'Search YouTube': 'YouTubeを検索', 'Search YouTube…': 'YouTubeを検索…', 'Suggestions': '候補', 'Search': '検索', 'Searching…': '検索中…',
    'Results': '検索結果', 'Search results': '検索結果', 'Select all': 'すべて選択', 'Select none': '選択を解除', 'Clear results': '結果を消す',
    'Type what you are looking for, or paste a link in the panel on the right. Tick the results you want, or double-click one, and they go to the queue.': '探したいものを入力するか、右のパネルにリンクを貼り付けてください。欲しい結果にチェックを入れるか、ダブルクリックするとキューに入ります。',
    'Nothing found': '見つかりませんでした', 'YouTube has no results for “{query}”. Try other words.': '「{query}」の検索結果はありません。別の言葉で試してください。',
    '{n} selected': '{n}件選択中', 'Add {n} to the queue': '{n}件をキューに追加', 'Add to the queue': 'キューに追加', 'In the queue': 'キューに追加済み',
    'Select {title}': '{title}を選択', 'Open on YouTube': 'YouTubeで開く', 'Open on X': 'Xで開く', 'Open on Instagram': 'Instagramで開く', 'Listen first': '試聴する', 'Pause': '一時停止', 'Play': '再生', 'LIVE': 'ライブ',
    'A live stream cannot be previewed': 'ライブ配信は試聴できません', 'A live stream cannot be downloaded': 'ライブ配信はダウンロードできません',
    'Loading more results…': '続きを読み込み中…', 'No more results': 'これ以上の結果はありません', 'Scroll down for more results': '下にスクロールすると続きが表示されます',
    // player
    'Previous result': '前の結果', 'Next result': '次の結果', 'Position': '再生位置', 'Autoplay': '自動再生', 'Volume': '音量',
    'When a preview ends, play the next result': '試聴が終わったら次の結果を再生します',
    'Press ▶ on a result to hear it before you download it.': '結果の▶を押すと、ダウンロードの前に聴いて確かめられます。',
    'Could not play the preview: {error}': '試聴を再生できません：{error}', 'the sound could not be read': '音声を読み込めませんでした',
    // queue
    'Queue': 'キュー', 'Videos to download': 'ダウンロードする動画', 'Clear finished': '完了分を消す', 'Clear all': 'すべて消す',
    'Downloading · {p}': 'ダウンロード中・{p}', 'Encoding MP3 · {p}': 'MP3に変換中・{p}', 'Putting picture and sound together…': '映像と音声を結合中…',
    'YouTube refused; trying another way…': 'YouTubeに拒否されたため、別の方法を試しています…', 'Next in line': '順番待ち', 'Saved': '保存しました',
    'Saved · {got}p, not {want}p': '保存・{want}pではなく{got}p', 'Saved · only {got}p was to be had': '保存・{got}pしかありませんでした',
    'Failed': '失敗', 'Stopped': '中止', 'Ready': '準備完了', 'File name': 'ファイル名', 'Name the file (or double-click)': 'ファイル名を付ける（ダブルクリックでも可）',
    'Name the file for {title}': '{title}のファイル名を付ける', 'Remove': '削除', 'Remove {title}': '{title}を削除',
    '{n} videos added to the queue.': '{n}本の動画をキューに追加しました。', 'A live stream cannot be downloaded; wait until it has ended.': 'ライブ配信はダウンロードできません。配信が終わってからお試しください。',
    // settings
    'Link': 'リンク', 'YouTube, X or Instagram link': 'YouTube・X・Instagramのリンク', 'Paste a YouTube, X or Instagram link…': 'YouTube・X・Instagramのリンクを貼り付け…', 'Add': '追加', 'Reading…': '読み込み中…',
    'A video link adds that video; a playlist link adds every video in it. Posts on X and Instagram work too.': '動画のリンクはその動画を、再生リストのリンクは中の動画をすべて追加します。XとInstagramの投稿にも対応しています。',
    'Format': '形式', 'Video': '動画', 'Audio': '音声', 'Video only': '映像のみ', 'no sound': '音声なし', 'Quality': '画質', 'Best available': '最高画質', 'Smallest file': '最小サイズ',
    'A video that has no picture this large is saved at the largest it has.': 'この画質がない動画は、ある中で最も高い画質で保存します。',
    'Audio is always taken at the best quality YouTube has.': '音声は常にYouTubeにある最高音質で取得します。',
    'Save to': '保存先', 'Folder to save to': '保存先フォルダ', 'Change': '変更', 'Open folder': 'フォルダを開く',
    'File names': 'ファイル名', 'Text in front of every file name': 'すべてのファイル名の前に付ける文字', 'Text in front of every name (optional)': '名前の前に付ける文字（任意）',
    'Files are named after the video title. To name one yourself, double-click it in the queue.': 'ファイル名は動画のタイトルになります。自分で付けるには、キューの項目をダブルクリックしてください。',
    'Language': '言語', 'Auto': '自動', 'Follows the Windows display language when set to Auto.': '「自動」ではWindowsの表示言語に合わせます。',
    'Download': 'ダウンロード', 'Download {n}': '{n}件をダウンロード', ' (video only)': '（映像のみ）',
    // status bar and toasts
    'Starting…': '開始中…', 'Progress': '進行状況', 'Cancel': 'キャンセル', 'Notifications': '通知', 'Dismiss': '閉じる', 'Install': 'インストール',
    'Search YouTube or paste a link.': 'YouTubeを検索するか、リンクを貼り付けてください。', 'Downloading {title}': '{title} をダウンロード中', 'Starting the download…': 'ダウンロードを開始中…',
    'Reading the link…': 'リンクを読み込み中…', '1 video ready. Press Download.': '1本の準備ができました。「ダウンロード」を押してください。', '{n} videos ready. Press Download.': '{n}本の準備ができました。「ダウンロード」を押してください。',
    'Stopped. What was not finished is back in the queue.': '中止しました。終わっていないものはキューに戻しました。',
    '{failed} could not be downloaded; {done} saved. Press Download to try again.': '{failed}件はダウンロードできず、{done}件を保存しました。「ダウンロード」でもう一度試せます。',
    '{failed} could not be downloaded. Press Download to try again.': '{failed}件をダウンロードできませんでした。「ダウンロード」でもう一度試せます。',
    'Saved 1 file.': '1個のファイルを保存しました。', 'Saved {n} files.': '{n}個のファイルを保存しました。',
    'Looking for a newer yt-dlp…': '新しいyt-dlpを確認中…', 'yt-dlp is now {version}.': 'yt-dlpを{version}に更新しました。', 'yt-dlp {version} is the newest.': 'yt-dlp {version} は最新です。',
    'Get it': '入手', 'UT Downloader {version} is out (this is {current}).': 'UT Downloader {version} が出ました（現在は {current}）。', 'Installing…': 'インストール中…',
    'Could not start: {error}': '起動できません：{error}',
    // messages from the shell
    'Type something to search for.': '検索する言葉を入力してください。', 'Paste a YouTube, X or Instagram link.': 'YouTube・X・Instagramのリンクを貼り付けてください。',
    'No video was found behind this link.': 'このリンクに動画は見つかりませんでした。', 'This is a live stream; it can be downloaded once it has ended.': 'ライブ配信です。配信が終わるとダウンロードできます。',
    'A live stream cannot be previewed.': 'ライブ配信は試聴できません。', 'A download is already running.': 'すでにダウンロード中です。', 'Add a video first.': '先に動画を追加してください。',
    'Choose a folder to save to.': '保存先フォルダを選んでください。', 'This is not a video the app can open.': 'このアプリで開ける動画ではありません。',
    'The download tools are missing. Start UT Downloader again to set them up.': 'ダウンロードツールがありません。UT Downloaderを再起動してセットアップしてください。',
    'This copy runs without the installer; download the new version from the release page.': 'このコピーはインストーラーなしで動いています。リリースページから新しい版をダウンロードしてください。',
    'Wait until the downloads are finished, then install the update.': 'ダウンロードが終わってからアップデートをインストールしてください。',
    'The folder does not exist: {path}': 'フォルダがありません：{path}', 'The update could not be installed: {error}': 'アップデートをインストールできません：{error}',
    'Could not reach GitHub: {error}': 'GitHubに接続できません：{error}', 'Download failed: {error}': 'ダウンロードに失敗しました：{error}', 'Cannot write to {path}': '{path} に書き込めません',
    'The tools are not published yet ({url}).': 'ツールがまだ公開されていません（{url}）。', 'The download stopped before the end. Try again.': 'ダウンロードが途中で止まりました。もう一度お試しください。',
    'The checksum for the tools is not published; cannot verify the download.': 'ツールのチェックサムが公開されていないため、ダウンロードを検証できません。',
    'The tools archive is damaged (its checksum does not match). Try again.': 'ツールのアーカイブが壊れています（チェックサムが一致しません）。もう一度お試しください。',
    'The yt-dlp download is damaged (its checksum does not match). Try again.': 'yt-dlpのダウンロードが壊れています（チェックサムが一致しません）。もう一度お試しください。',
    'Could not find the latest yt-dlp release.': '最新のyt-dlpが見つかりませんでした。', 'yt-dlp is already being updated.': 'yt-dlpはすでに更新中です。', 'An installation is already running.': 'すでにインストール中です。',
    // what YouTube says, in plain words
    'YouTube suspects a bot on this connection and asks for a sign-in. Wait a while and try again.': 'YouTubeがこの接続をボットと疑い、ログインを求めています。しばらく待ってからお試しください。',
    'This video is private.': 'この動画は非公開です。', 'This video is not available.': 'この動画は利用できません。',
    'This video is age-restricted; YouTube gives it only to signed-in viewers.': 'この動画には年齢制限があり、ログインした視聴者にしか提供されません。',
    'This video is for channel members only.': 'この動画はチャンネルメンバー限定です。',
    'YouTube refused the download (403). Try again in a little while.': 'YouTubeがダウンロードを拒否しました（403）。少し待ってからお試しください。',
    'No connection to YouTube. Check the internet connection.': 'YouTubeに接続できません。インターネット接続を確認してください。',
    // first start
    'First start': '初回起動', 'Get the download tools': 'ダウンロードツールを入手',
    'UT Downloader works with three open-source programs. They are not in the installer; they are downloaded once, now. After that yt-dlp keeps itself up to date, so the app goes on working when YouTube changes.': 'UT Downloaderは3つのオープンソースのプログラムを使います。インストーラーには含まれず、いま一度だけダウンロードします。その後はyt-dlpが自動で最新になるので、YouTubeが変わってもアプリは動き続けます。',
    'Talks to YouTube': 'YouTubeとやり取りする', 'Joins picture and sound, makes MP3s': '映像と音声を結合し、MP3を作る', "Solves YouTube's player puzzles": 'YouTubeプレーヤーの認証を解く',
    'Installs to': 'インストール先', 'Download the tools': 'ツールをダウンロード', 'Download and install': 'ダウンロードしてインストール', 'Download and update': 'ダウンロードして更新',
    'Nothing is installed yet.': 'まだ何もインストールされていません。', 'Download started': 'ダウンロードを開始しました', 'The tools are installed': 'ツールをインストールしました', 'Opening UT Downloader…': 'UT Downloaderを開いています…',
    'Update the download tools': 'ダウンロードツールを更新', 'This version of UT Downloader needs newer tools than the ones installed. They are downloaded once more.': 'このUT Downloaderには、インストール済みのものより新しいツールが必要です。もう一度ダウンロードします。',
    'ffmpeg and QuickJS are taken from {file}; only yt-dlp is downloaded.': 'ffmpegとQuickJSは {file} から取り出し、yt-dlpだけをダウンロードします。',
    '{name} · {done} of {total}': '{name}・{done} / {total}', ' · {s} s left': '・残り{s}秒', 'Downloading {name}…': '{name}をダウンロード中…', 'Checking the file…': 'ファイルを確認中…', 'Unpacking {name}…': '{name}を展開中…',
  },
  ko: {
    // header and search
    'Look for a newer yt-dlp': '새 yt-dlp 확인', 'Buy the maker a coffee on Ko-fi': 'Ko-fi에서 만든 사람에게 커피 한 잔', 'Support': '후원하기',
    'Theme: light, dark, 1 or 2': '테마: 밝게, 어둡게, 1, 2', 'Download workspace': '다운로드 화면',
    'Search YouTube': '유튜브 검색', 'Search YouTube…': '유튜브에서 검색…', 'Suggestions': '추천 검색어', 'Search': '검색', 'Searching…': '검색 중…',
    'Results': '검색 결과', 'Search results': '검색 결과', 'Select all': '전체 선택', 'Select none': '선택 해제', 'Clear results': '결과 지우기',
    'Type what you are looking for, or paste a link in the panel on the right. Tick the results you want, or double-click one, and they go to the queue.': '찾고 싶은 것을 입력하거나, 오른쪽 패널에 링크를 붙여넣으세요. 원하는 결과를 체크하거나 더블클릭하면 대기열에 들어갑니다.',
    'Nothing found': '검색 결과가 없습니다', 'YouTube has no results for “{query}”. Try other words.': '“{query}”에 대한 결과가 없습니다. 다른 검색어로 찾아보세요.',
    '{n} selected': '{n}개 선택', 'Add {n} to the queue': '{n}개 대기열에 추가', 'Add to the queue': '대기열에 추가', 'In the queue': '대기열에 있음',
    'Select {title}': '{title} 선택', 'Open on YouTube': '유튜브에서 열기', 'Open on X': 'X에서 열기', 'Open on Instagram': '인스타그램에서 열기', 'Listen first': '미리듣기', 'Pause': '일시정지', 'Play': '재생', 'LIVE': '라이브',
    'A live stream cannot be previewed': '라이브 방송은 미리 들을 수 없습니다', 'A live stream cannot be downloaded': '라이브 방송은 다운로드할 수 없습니다',
    'Loading more results…': '결과를 더 불러오는 중…', 'No more results': '더 이상 결과가 없습니다', 'Scroll down for more results': '아래로 스크롤하면 결과가 더 나옵니다',
    // player
    'Previous result': '이전 결과', 'Next result': '다음 결과', 'Position': '재생 위치', 'Autoplay': '자동재생', 'Volume': '볼륨',
    'When a preview ends, play the next result': '미리듣기가 끝나면 다음 결과를 이어서 재생합니다',
    'Press ▶ on a result to hear it before you download it.': '결과의 ▶를 누르면 받기 전에 먼저 들어볼 수 있습니다.',
    'Could not play the preview: {error}': '미리듣기를 재생할 수 없습니다: {error}', 'the sound could not be read': '소리를 읽지 못했습니다',
    // queue
    'Queue': '대기열', 'Videos to download': '다운로드할 영상', 'Clear finished': '완료 항목 지우기', 'Clear all': '모두 지우기',
    'Downloading · {p}': '다운로드 중 · {p}', 'Encoding MP3 · {p}': 'MP3로 인코딩 중 · {p}', 'Putting picture and sound together…': '영상과 소리를 합치는 중…',
    'YouTube refused; trying another way…': '유튜브가 거부해서 다른 방법으로 시도하는 중…', 'Next in line': '차례 대기 중', 'Saved': '저장됨',
    'Saved · {got}p, not {want}p': '저장됨 · {want}p 대신 {got}p', 'Saved · only {got}p was to be had': '저장됨 · {got}p까지만 받을 수 있었습니다',
    'Failed': '실패', 'Stopped': '중지됨', 'Ready': '준비됨', 'File name': '파일 이름', 'Name the file (or double-click)': '파일 이름 바꾸기 (더블클릭해도 됩니다)',
    'Name the file for {title}': '{title} 파일 이름 바꾸기', 'Remove': '삭제', 'Remove {title}': '{title} 삭제',
    '{n} videos added to the queue.': '영상 {n}개를 대기열에 추가했습니다.', 'A live stream cannot be downloaded; wait until it has ended.': '라이브 방송은 다운로드할 수 없습니다. 방송이 끝난 뒤에 받아 주세요.',
    // settings
    'Link': '링크', 'YouTube, X or Instagram link': '유튜브·X·인스타그램 링크', 'Paste a YouTube, X or Instagram link…': '유튜브·X·인스타 링크 붙여넣기…', 'Add': '추가', 'Reading…': '읽는 중…',
    'A video link adds that video; a playlist link adds every video in it. Posts on X and Instagram work too.': '영상 링크는 그 영상을, 재생목록 링크는 안에 있는 영상을 모두 추가합니다. X(트위터)와 인스타그램 게시물도 됩니다.',
    'Format': '저장 형식', 'Video': '영상', 'Audio': '오디오', 'Video only': '영상만', 'no sound': '소리 없음', 'Quality': '화질', 'Best available': '최고 화질', 'Smallest file': '최저 화질',
    'A video that has no picture this large is saved at the largest it has.': '이 화질이 없는 영상은 있는 것 중 가장 높은 화질로 저장합니다.',
    'Audio is always taken at the best quality YouTube has.': '오디오는 항상 유튜브에 있는 가장 좋은 음질로 받습니다.',
    'Save to': '저장 위치', 'Folder to save to': '저장할 폴더', 'Change': '변경', 'Open folder': '폴더 열기',
    'File names': '파일 이름', 'Text in front of every file name': '모든 파일 이름 앞에 붙일 글자', 'Text in front of every name (optional)': '이름 앞에 붙일 글자 (선택)',
    'Files are named after the video title. To name one yourself, double-click it in the queue.': '파일 이름은 영상 제목을 따릅니다. 직접 정하려면 대기열에서 더블클릭하세요.',
    'Language': '언어', 'Auto': '자동', 'Follows the Windows display language when set to Auto.': '자동이면 Windows 표시 언어를 따릅니다.',
    'Download': '다운로드', 'Download {n}': '{n}개 다운로드', ' (video only)': ' (영상만)',
    // status bar and toasts
    'Starting…': '시작하는 중…', 'Progress': '진행률', 'Cancel': '취소', 'Notifications': '알림', 'Dismiss': '닫기', 'Install': '설치',
    'Search YouTube or paste a link.': '유튜브에서 검색하거나 링크를 붙여넣으세요.', 'Downloading {title}': '{title} 다운로드 중', 'Starting the download…': '다운로드를 시작하는 중…',
    'Reading the link…': '링크를 읽는 중…', '1 video ready. Press Download.': '영상 1개가 준비됐습니다. 다운로드를 누르세요.', '{n} videos ready. Press Download.': '영상 {n}개가 준비됐습니다. 다운로드를 누르세요.',
    'Stopped. What was not finished is back in the queue.': '중지했습니다. 끝나지 않은 항목은 대기열로 돌아갔습니다.',
    '{failed} could not be downloaded; {done} saved. Press Download to try again.': '{failed}개는 받지 못했고 {done}개를 저장했습니다. 다운로드를 누르면 다시 시도합니다.',
    '{failed} could not be downloaded. Press Download to try again.': '{failed}개를 받지 못했습니다. 다운로드를 누르면 다시 시도합니다.',
    'Saved 1 file.': '파일 1개를 저장했습니다.', 'Saved {n} files.': '파일 {n}개를 저장했습니다.',
    'Looking for a newer yt-dlp…': '새 yt-dlp를 확인하는 중…', 'yt-dlp is now {version}.': 'yt-dlp를 {version}(으)로 업데이트했습니다.', 'yt-dlp {version} is the newest.': 'yt-dlp {version}이(가) 최신입니다.',
    'Get it': '받기', 'UT Downloader {version} is out (this is {current}).': 'UT Downloader {version}이(가) 나왔습니다 (현재 {current}).', 'Installing…': '설치 중…',
    'Could not start: {error}': '시작할 수 없습니다: {error}',
    // messages from the shell
    'Type something to search for.': '검색어를 입력하세요.', 'Paste a YouTube, X or Instagram link.': '유튜브, X, 인스타그램 링크를 붙여넣으세요.',
    'No video was found behind this link.': '이 링크에서 영상을 찾지 못했습니다.', 'This is a live stream; it can be downloaded once it has ended.': '라이브 방송입니다. 방송이 끝나면 받을 수 있습니다.',
    'A live stream cannot be previewed.': '라이브 방송은 미리 들을 수 없습니다.', 'A download is already running.': '이미 다운로드가 진행 중입니다.', 'Add a video first.': '먼저 영상을 추가하세요.',
    'Choose a folder to save to.': '저장할 폴더를 정하세요.', 'This is not a video the app can open.': '이 앱에서 열 수 있는 영상이 아닙니다.',
    'The download tools are missing. Start UT Downloader again to set them up.': '다운로드 도구가 없습니다. UT Downloader를 다시 실행해 설치하세요.',
    'This copy runs without the installer; download the new version from the release page.': '이 사본은 설치 없이 실행 중입니다. 릴리스 페이지에서 새 버전을 받아 주세요.',
    'Wait until the downloads are finished, then install the update.': '다운로드가 끝난 뒤에 업데이트를 설치하세요.',
    'The folder does not exist: {path}': '폴더가 없습니다: {path}', 'The update could not be installed: {error}': '업데이트를 설치할 수 없습니다: {error}',
    'Could not reach GitHub: {error}': 'GitHub에 연결할 수 없습니다: {error}', 'Download failed: {error}': '다운로드에 실패했습니다: {error}', 'Cannot write to {path}': '{path}에 쓸 수 없습니다',
    'The tools are not published yet ({url}).': '도구가 아직 공개되지 않았습니다 ({url}).', 'The download stopped before the end. Try again.': '다운로드가 중간에 끊겼습니다. 다시 시도하세요.',
    'The checksum for the tools is not published; cannot verify the download.': '도구의 체크섬이 공개되지 않아 다운로드를 검증할 수 없습니다.',
    'The tools archive is damaged (its checksum does not match). Try again.': '도구 압축 파일이 손상됐습니다 (체크섬 불일치). 다시 시도하세요.',
    'The yt-dlp download is damaged (its checksum does not match). Try again.': 'yt-dlp 다운로드가 손상됐습니다 (체크섬 불일치). 다시 시도하세요.',
    'Could not find the latest yt-dlp release.': '최신 yt-dlp를 찾지 못했습니다.', 'yt-dlp is already being updated.': 'yt-dlp를 이미 업데이트하는 중입니다.', 'An installation is already running.': '이미 설치가 진행 중입니다.',
    // what YouTube says, in plain words
    'YouTube suspects a bot on this connection and asks for a sign-in. Wait a while and try again.': '유튜브가 이 연결을 봇으로 의심해 로그인을 요구합니다. 잠시 후 다시 시도하세요.',
    'This video is private.': '비공개 영상입니다.', 'This video is not available.': '볼 수 없는 영상입니다.',
    'This video is age-restricted; YouTube gives it only to signed-in viewers.': '연령 제한 영상이라 유튜브가 로그인한 시청자에게만 제공합니다.',
    'This video is for channel members only.': '채널 멤버십 전용 영상입니다.',
    'YouTube refused the download (403). Try again in a little while.': '유튜브가 다운로드를 거부했습니다 (403). 잠시 후 다시 시도하세요.',
    'No connection to YouTube. Check the internet connection.': '유튜브에 연결할 수 없습니다. 인터넷 연결을 확인하세요.',
    // first start
    'First start': '첫 실행', 'Get the download tools': '다운로드 도구 받기',
    'UT Downloader works with three open-source programs. They are not in the installer; they are downloaded once, now. After that yt-dlp keeps itself up to date, so the app goes on working when YouTube changes.': 'UT Downloader는 오픈소스 프로그램 세 개로 동작합니다. 설치 파일에는 들어 있지 않고, 지금 한 번만 내려받습니다. 그 뒤로는 yt-dlp가 스스로 최신으로 유지되어, 유튜브가 바뀌어도 앱이 계속 동작합니다.',
    'Talks to YouTube': '유튜브와 통신', 'Joins picture and sound, makes MP3s': '영상과 소리를 합치고 MP3를 만듭니다', "Solves YouTube's player puzzles": '유튜브 플레이어 인증을 풉니다',
    'Installs to': '설치 위치', 'Download the tools': '도구 다운로드', 'Download and install': '다운로드 후 설치', 'Download and update': '다운로드 후 업데이트',
    'Nothing is installed yet.': '아직 설치된 것이 없습니다.', 'Download started': '다운로드를 시작했습니다', 'The tools are installed': '도구를 설치했습니다', 'Opening UT Downloader…': 'UT Downloader를 여는 중…',
    'Update the download tools': '다운로드 도구 업데이트', 'This version of UT Downloader needs newer tools than the ones installed. They are downloaded once more.': '이 버전의 UT Downloader에는 설치된 것보다 새 도구가 필요합니다. 한 번 더 내려받습니다.',
    'ffmpeg and QuickJS are taken from {file}; only yt-dlp is downloaded.': 'ffmpeg와 QuickJS는 {file}에서 가져오고, yt-dlp만 내려받습니다.',
    '{name} · {done} of {total}': '{name} · {done} / {total}', ' · {s} s left': ' · {s}초 남음', 'Downloading {name}…': '{name} 다운로드 중…', 'Checking the file…': '파일 확인 중…', 'Unpacking {name}…': '{name} 압축 푸는 중…',
  },
  zh: {
    // header and search
    'Look for a newer yt-dlp': '检查新版 yt-dlp', 'Buy the maker a coffee on Ko-fi': '在 Ko-fi 上请作者喝杯咖啡', 'Support': '赞助',
    'Theme: light, dark, 1 or 2': '主题：浅色、深色、1、2', 'Download workspace': '下载界面',
    'Search YouTube': '搜索 YouTube', 'Search YouTube…': '搜索 YouTube…', 'Suggestions': '搜索建议', 'Search': '搜索', 'Searching…': '正在搜索…',
    'Results': '搜索结果', 'Search results': '搜索结果', 'Select all': '全选', 'Select none': '取消选择', 'Clear results': '清除结果',
    'Type what you are looking for, or paste a link in the panel on the right. Tick the results you want, or double-click one, and they go to the queue.': '输入想找的内容，或在右侧面板粘贴链接。勾选想要的结果，或双击其中一个，它们就会进入队列。',
    'Nothing found': '没有找到', 'YouTube has no results for “{query}”. Try other words.': '没有“{query}”的搜索结果。请换个关键词试试。',
    '{n} selected': '已选 {n} 个', 'Add {n} to the queue': '将 {n} 个加入队列', 'Add to the queue': '加入队列', 'In the queue': '已在队列中',
    'Select {title}': '选择 {title}', 'Open on YouTube': '在 YouTube 上打开', 'Open on X': '在 X 上打开', 'Open on Instagram': '在 Instagram 上打开', 'Listen first': '先试听', 'Pause': '暂停', 'Play': '播放', 'LIVE': '直播',
    'A live stream cannot be previewed': '直播无法试听', 'A live stream cannot be downloaded': '直播无法下载',
    'Loading more results…': '正在加载更多结果…', 'No more results': '没有更多结果了', 'Scroll down for more results': '向下滚动查看更多结果',
    // player
    'Previous result': '上一个结果', 'Next result': '下一个结果', 'Position': '播放位置', 'Autoplay': '自动播放', 'Volume': '音量',
    'When a preview ends, play the next result': '试听结束后接着播放下一个结果',
    'Press ▶ on a result to hear it before you download it.': '点击结果上的 ▶，可以在下载前先听一听。',
    'Could not play the preview: {error}': '无法播放试听：{error}', 'the sound could not be read': '无法读取音频',
    // queue
    'Queue': '队列', 'Videos to download': '待下载的视频', 'Clear finished': '清除已完成', 'Clear all': '全部清除',
    'Downloading · {p}': '下载中 · {p}', 'Encoding MP3 · {p}': '正在转为 MP3 · {p}', 'Putting picture and sound together…': '正在合并画面和声音…',
    'YouTube refused; trying another way…': 'YouTube 拒绝了请求，正在换一种方式…', 'Next in line': '排队中', 'Saved': '已保存',
    'Saved · {got}p, not {want}p': '已保存 · {got}p（而非 {want}p）', 'Saved · only {got}p was to be had': '已保存 · 只能取得 {got}p',
    'Failed': '失败', 'Stopped': '已停止', 'Ready': '就绪', 'File name': '文件名', 'Name the file (or double-click)': '修改文件名（也可双击）',
    'Name the file for {title}': '修改 {title} 的文件名', 'Remove': '移除', 'Remove {title}': '移除 {title}',
    '{n} videos added to the queue.': '已将 {n} 个视频加入队列。', 'A live stream cannot be downloaded; wait until it has ended.': '直播无法下载，请等直播结束后再试。',
    // settings
    'Link': '链接', 'YouTube, X or Instagram link': 'YouTube、X 或 Instagram 链接', 'Paste a YouTube, X or Instagram link…': '粘贴 YouTube、X 或 Instagram 链接…', 'Add': '添加', 'Reading…': '读取中…',
    'A video link adds that video; a playlist link adds every video in it. Posts on X and Instagram work too.': '视频链接会添加该视频，播放列表链接会添加其中的全部视频。也支持 X 和 Instagram 的帖子。',
    'Format': '格式', 'Video': '视频', 'Audio': '音频', 'Video only': '仅画面', 'no sound': '无声音', 'Quality': '画质', 'Best available': '最高画质', 'Smallest file': '最小文件',
    'A video that has no picture this large is saved at the largest it has.': '没有该画质的视频会以它拥有的最高画质保存。',
    'Audio is always taken at the best quality YouTube has.': '音频始终以 YouTube 提供的最佳音质获取。',
    'Save to': '保存到', 'Folder to save to': '保存文件夹', 'Change': '更改', 'Open folder': '打开文件夹',
    'File names': '文件名', 'Text in front of every file name': '加在每个文件名前面的文字', 'Text in front of every name (optional)': '加在名称前面的文字（可选）',
    'Files are named after the video title. To name one yourself, double-click it in the queue.': '文件以视频标题命名。想自己命名，请在队列中双击该项。',
    'Language': '语言', 'Auto': '自动', 'Follows the Windows display language when set to Auto.': '设为“自动”时跟随 Windows 显示语言。',
    'Download': '下载', 'Download {n}': '下载 {n} 个', ' (video only)': '（仅画面）',
    // status bar and toasts
    'Starting…': '正在启动…', 'Progress': '进度', 'Cancel': '取消', 'Notifications': '通知', 'Dismiss': '关闭', 'Install': '安装',
    'Search YouTube or paste a link.': '搜索 YouTube 或粘贴链接。', 'Downloading {title}': '正在下载 {title}', 'Starting the download…': '正在开始下载…',
    'Reading the link…': '正在读取链接…', '1 video ready. Press Download.': '1 个视频已就绪。请点击“下载”。', '{n} videos ready. Press Download.': '{n} 个视频已就绪。请点击“下载”。',
    'Stopped. What was not finished is back in the queue.': '已停止。未完成的项目已放回队列。',
    '{failed} could not be downloaded; {done} saved. Press Download to try again.': '{failed} 个未能下载，已保存 {done} 个。点击“下载”可重试。',
    '{failed} could not be downloaded. Press Download to try again.': '{failed} 个未能下载。点击“下载”可重试。',
    'Saved 1 file.': '已保存 1 个文件。', 'Saved {n} files.': '已保存 {n} 个文件。',
    'Looking for a newer yt-dlp…': '正在检查新版 yt-dlp…', 'yt-dlp is now {version}.': 'yt-dlp 已更新到 {version}。', 'yt-dlp {version} is the newest.': 'yt-dlp {version} 已是最新。',
    'Get it': '获取', 'UT Downloader {version} is out (this is {current}).': 'UT Downloader {version} 已发布（当前为 {current}）。', 'Installing…': '正在安装…',
    'Could not start: {error}': '无法启动：{error}',
    // messages from the shell
    'Type something to search for.': '请输入要搜索的内容。', 'Paste a YouTube, X or Instagram link.': '请粘贴 YouTube、X 或 Instagram 链接。',
    'No video was found behind this link.': '这个链接里没有找到视频。', 'This is a live stream; it can be downloaded once it has ended.': '这是直播，结束后才能下载。',
    'A live stream cannot be previewed.': '直播无法试听。', 'A download is already running.': '已有下载在进行。', 'Add a video first.': '请先添加视频。',
    'Choose a folder to save to.': '请选择保存文件夹。', 'This is not a video the app can open.': '这不是本应用能打开的视频。',
    'The download tools are missing. Start UT Downloader again to set them up.': '缺少下载工具。请重新启动 UT Downloader 进行设置。',
    'This copy runs without the installer; download the new version from the release page.': '此副本未经安装程序运行，请从发布页面下载新版本。',
    'Wait until the downloads are finished, then install the update.': '请等下载完成后再安装更新。',
    'The folder does not exist: {path}': '文件夹不存在：{path}', 'The update could not be installed: {error}': '无法安装更新：{error}',
    'Could not reach GitHub: {error}': '无法连接 GitHub：{error}', 'Download failed: {error}': '下载失败：{error}', 'Cannot write to {path}': '无法写入 {path}',
    'The tools are not published yet ({url}).': '工具尚未发布（{url}）。', 'The download stopped before the end. Try again.': '下载中途停止了。请重试。',
    'The checksum for the tools is not published; cannot verify the download.': '工具的校验和尚未发布，无法验证下载内容。',
    'The tools archive is damaged (its checksum does not match). Try again.': '工具压缩包已损坏（校验和不匹配）。请重试。',
    'The yt-dlp download is damaged (its checksum does not match). Try again.': 'yt-dlp 下载已损坏（校验和不匹配）。请重试。',
    'Could not find the latest yt-dlp release.': '找不到最新的 yt-dlp。', 'yt-dlp is already being updated.': 'yt-dlp 正在更新中。', 'An installation is already running.': '已有安装在进行。',
    // what YouTube says, in plain words
    'YouTube suspects a bot on this connection and asks for a sign-in. Wait a while and try again.': 'YouTube 怀疑此连接是机器人并要求登录。请稍后再试。',
    'This video is private.': '这是私享视频。', 'This video is not available.': '此视频无法观看。',
    'This video is age-restricted; YouTube gives it only to signed-in viewers.': '此视频有年龄限制，YouTube 只提供给已登录的观众。',
    'This video is for channel members only.': '此视频仅限频道会员观看。',
    'YouTube refused the download (403). Try again in a little while.': 'YouTube 拒绝了下载（403）。请稍后再试。',
    'No connection to YouTube. Check the internet connection.': '无法连接 YouTube。请检查网络连接。',
    // first start
    'First start': '首次启动', 'Get the download tools': '获取下载工具',
    'UT Downloader works with three open-source programs. They are not in the installer; they are downloaded once, now. After that yt-dlp keeps itself up to date, so the app goes on working when YouTube changes.': 'UT Downloader 依靠三个开源程序工作。它们不在安装包里，只需现在下载一次。之后 yt-dlp 会自动保持最新，YouTube 有变动时应用也能继续使用。',
    'Talks to YouTube': '与 YouTube 通信', 'Joins picture and sound, makes MP3s': '合并画面和声音，制作 MP3', "Solves YouTube's player puzzles": '解开 YouTube 播放器的验证',
    'Installs to': '安装位置', 'Download the tools': '下载工具', 'Download and install': '下载并安装', 'Download and update': '下载并更新',
    'Nothing is installed yet.': '尚未安装任何内容。', 'Download started': '已开始下载', 'The tools are installed': '工具已安装', 'Opening UT Downloader…': '正在打开 UT Downloader…',
    'Update the download tools': '更新下载工具', 'This version of UT Downloader needs newer tools than the ones installed. They are downloaded once more.': '此版本的 UT Downloader 需要比已安装的更新的工具，将重新下载一次。',
    'ffmpeg and QuickJS are taken from {file}; only yt-dlp is downloaded.': 'ffmpeg 和 QuickJS 取自 {file}，只下载 yt-dlp。',
    '{name} · {done} of {total}': '{name} · {done} / {total}', ' · {s} s left': ' · 剩余 {s} 秒', 'Downloading {name}…': '正在下载 {name}…', 'Checking the file…': '正在检查文件…', 'Unpacking {name}…': '正在解压 {name}…',
  },
};

const STORAGE = 'ut-downloader-language';
let choice = '';     // '' follows Windows; otherwise one of LANGUAGES
let current = 'en';  // the language in use

/** The language Windows shows, when it is one of ours; English otherwise. */
export function detect() {
  const tags = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of tags) {
    const code = String(tag || '').toLowerCase().slice(0, 2);
    if (LANGUAGES.includes(code)) return code;
  }
  return 'en';
}

/** Switches the language: a saved choice, or '' to follow Windows. Re-translates the static text. */
export function setLanguage(saved) {
  choice = LANGUAGES.includes(saved) ? saved : '';
  current = choice || detect();
  document.documentElement.lang = current === 'zh' ? 'zh-CN' : current;
  try { if (choice) localStorage.setItem(STORAGE, choice); else localStorage.removeItem(STORAGE); } catch {}
  applyStatic();
}

export function language() { return current; }
export function languageChoice() { return choice; }

/** The saved choice from the last start, so the first paint is already in the right language. */
export function storedChoice() {
  try { return localStorage.getItem(STORAGE) || ''; } catch { return ''; }
}

/** Translates one of the interface's strings; {name} fields are filled from vars. */
export function t(key, vars) {
  let text = DICT[current]?.[key] ?? key;
  if (vars) for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
  return text;
}

// What yt-dlp reports for the common refusals, said in plain words (in English too).
const PLAIN = [
  [/Sign in to confirm you.?re not a bot/i, 'YouTube suspects a bot on this connection and asks for a sign-in. Wait a while and try again.'],
  [/confirm your age|age-restricted/i, 'This video is age-restricted; YouTube gives it only to signed-in viewers.'],
  [/members-only|available to this channel's members|Join this channel/i, 'This video is for channel members only.'],
  [/Private video/i, 'This video is private.'],
  [/Video unavailable|This video is not available|has been removed/i, 'This video is not available.'],
  [/HTTP Error 403/i, 'YouTube refused the download (403). Try again in a little while.'],
  [/getaddrinfo failed|Name or service not known|name resolution|Unable to download webpage|Unable to download API page|No address associated/i,
    'No connection to YouTube. Check the internet connection.'],
];

// Messages from the shell that carry a variable part.
const PATTERNS = [
  [/^The folder does not exist: (.*)$/s, m => t('The folder does not exist: {path}', {path: m[1]})],
  [/^The update could not be installed: (.*)$/s, m => t('The update could not be installed: {error}', {error: m[1]})],
  [/^Could not reach GitHub: (.*)$/s, m => t('Could not reach GitHub: {error}', {error: m[1]})],
  [/^Download failed: (.*)$/s, m => t('Download failed: {error}', {error: m[1]})],
  [/^Cannot write to (.*)$/s, m => t('Cannot write to {path}', {path: m[1]})],
  [/^The tools archive is not published yet \((.*)\)\.$/s, m => t('The tools are not published yet ({url}).', {url: m[1]})],
];

/** Translates a message from the shell or from yt-dlp when it is one we know; otherwise returns it as is. */
export function tm(message) {
  if (!message) return '';
  for (const [pattern, plain] of PLAIN) if (pattern.test(message)) return t(plain);
  const direct = DICT[current]?.[message];
  if (direct) return direct;
  for (const [pattern, translate] of PATTERNS) {
    const match = pattern.exec(message);
    if (match) return translate(match);
  }
  return message;
}

/** Translates the markup: [data-i18n] text and [data-i18n-attr="title placeholder …"] attributes.
    The English text is read from the element the first time and kept as the key. */
export function applyStatic(root = document) {
  for (const element of root.querySelectorAll('[data-i18n]')) {
    if (!element.dataset.i18n) element.dataset.i18n = element.textContent.trim();
    element.textContent = t(element.dataset.i18n);
  }
  for (const element of root.querySelectorAll('[data-i18n-attr]')) {
    for (const attribute of element.dataset.i18nAttr.split(/\s+/)) {
      const key = `data-i18n-${attribute}`;
      if (!element.hasAttribute(key)) element.setAttribute(key, element.getAttribute(attribute) ?? '');
      element.setAttribute(attribute, t(element.getAttribute(key)));
    }
  }
}
