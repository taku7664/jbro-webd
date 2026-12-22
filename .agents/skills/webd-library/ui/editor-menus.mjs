// 메뉴, 도움말과 키 입력이 같은 조합을 사용한다.
export const keys = {
  save: "Ctrl+S",
  saveAs: "Ctrl+Shift+S",
  undo: "Ctrl+Z",
  redo: "Ctrl+Shift+Z",
  copy: "Ctrl+C",
  cut: "Ctrl+X",
  paste: "Ctrl+V",
  pasteChild: "Ctrl+Shift+V",
  duplicate: "Ctrl+D",
  remove: "Delete",
  rename: "F2",
  wrap: "Ctrl+Shift+G",
  comment: "Ctrl+Alt+M",
  newChild: "Alt+Shift+N",
  pick: "V",
  zoomIn: "Ctrl+=",
  zoomOut: "Ctrl+-",
  resetZoom: "Ctrl+0",
  fit: "F",
  home: "Home",
  fitPhysical: "Shift+1"
};

/** 단독 메뉴 바와 통합 화면의 더보기 메뉴가 같은 명령을 쓴다. @param {object} view @returns {object} */
export function createEditorMenus(view) {
  const {
    $,
    ID,
    S,
    HIDDEN_ATTR,
    journal,
    undo,
    redo,
    fitView,
    zoomTo,
    zoomStep,
    toggleHidden,
    setPick,
    readClip,
    copySelected,
    paste,
    duplicateSelected,
    deleteSelected,
    wrapInParent,
    CREATE,
    createElement,
    startRename,
    label,
    showTab,
    LIB,
    selLive,
    copyText,
    selectedCssText,
    restoreVersion,
    startOnboarding,
    showHelp,
    openThemePicker,
    canSave,
    save,
    buildSystem
  } = view;
  const EDITOR_MENUS = [
    {
      label: "파일",
      items: () =>
          [{label: "저장", icon: "save", key: keys.save, disabled: !canSave(), run: () => save()},
           {
             label: "이전 버전",
             icon: "undo",
             disabled: !LIB.history.length,
             sub: () => LIB.history.map((v) => ({
                                          label: v.at,
                                          icon: "history",
                                          tip: `${v.at} 버전으로 되돌리기\n새 버전으로 다시 저장해요.`,
                                          run: () => restoreVersion(v)
                                        }))
           },
           null,
           {
             label: "원본 새 탭에서 열기",
             icon: "external",
             run: () => window.open(`/lib/${encodeURIComponent(ID)}/component.html`, "_blank", "noopener")
           },
           {
             label: "디자인 시스템 출력",
             icon: "download",
             disabled: !S.tokens?.project,
             tip: "토큰 CSS·Tailwind·DTCG·DESIGN.md·스타일가이드·컴포넌트 조각을 라이브러리의 system 폴더에 만들어요.",
             run: buildSystem
           },
  ]
    },
    {
      label: "편집",
      items: () => {
        const sel = selLive(), can = S.struct.ok, clip = readClip();
        return [
          {label: "되돌리기", icon: "undo", key: keys.undo, disabled: !journal.can("undo"), run: undo},
          {label: "다시 실행", icon: "redo", key: keys.redo, disabled: !journal.can("redo"), run: redo},
          null,
          {label: "잘라내기", icon: "cut", key: keys.cut, disabled: !sel || !can, run: () => copySelected(true)},
          {label: "복사", icon: "copy", key: keys.copy, disabled: !sel, run: () => copySelected(false)},
          {label: "붙여넣기", icon: "paste", key: keys.paste, disabled: !clip?.html || !can, run: () => paste(false)},
          {
            label: "자식으로 붙여넣기",
            icon: "paste-child",
            key: keys.pasteChild,
            disabled: !clip?.html || !can,
            run: () => paste(true)
          },
          {label: "복제", icon: "duplicate", key: keys.duplicate, disabled: !sel || !can, run: duplicateSelected},
          {label: "삭제", icon: "trash", key: keys.remove, disabled: !sel || !can, run: deleteSelected},
          null,
          {
            label: "요소 만들기",
            icon: "plus",
            disabled: !can,
            sub: () => Object.entries(CREATE).map(([k, d]) => ({
                                                    label: sel ? `자식 ${d.label}` : d.label,
                                                    icon: d.icon,
                                                    run: () => createElement(k, sel ? S.selPath : null)
                                                  }))
          },
          {label: "빈 부모 만들기", icon: "wrap-parent", key: keys.wrap, disabled: !sel || !can, run: wrapInParent},
          {
            label: "이름 바꾸기",
            icon: "edit",
            key: keys.rename,
            disabled: !sel || !can,
            run: () => startRename(S.selPath)
          },
          {
            label: sel?.hasAttribute(HIDDEN_ATTR) ? "보이기" : "숨기기",
            icon: sel?.hasAttribute(HIDDEN_ATTR) ? "eye" : "eye-off",
            disabled: !sel || !can,
            tip: "숨기기·보이기\n자리는 그대로 두고 화면·내보내기에서 숨겨요.",
            run: () => toggleHidden(S.selPath)
          },
          null,
          {
            label: "요소 이름 복사",
            icon: "hash",
            disabled: !sel,
            tip: "요소 이름 복사",
            run: () => copyText(label(sel), `복사함: ${label(sel)}`)
          },
          {
            label: "요소 CSS 복사",
            icon: "code",
            disabled: !sel,
            tip: "요소 CSS 복사",
            run: () => copyText(`/* ${label(sel)} */\n${selectedCssText()}`, `CSS를 복사했어요: ${label(sel)}`)
          },
        ];
      }
    },
    {
      label: "보기",
      items:
          () =>
              [{label: "화면 테마…", icon: "theme", run: openThemePicker},
               {label: "패널 배치 초기화", icon: "panel-dock", run: () => view.dock.reset()},
               null,
               {
                 label: "선택 모드",
                 icon: "pick",
                 key: keys.pick,
                 checked: S.pick,
                 tip: "선택 모드",
                 run: () => setPick(true)
               },
               {
                 label: "보기 모드",
                 icon: "eye",
                 key: keys.pick,
                 checked: !S.pick,
                 tip: "보기 모드",
                 run: () => setPick(false)
               },
               null,
               {label: "확대", icon: "zoom", key: keys.zoomIn, run: () => zoomStep(1)},
               {label: "축소", icon: "zoom-out", key: keys.zoomOut, run: () => zoomStep(-1)},
               {
                 label: "보기 배율",
                 icon: "stretch",
                 sub:
                     () =>
                         [{
                           label: "원본 크기",
                           icon: "size-original",
                           key: keys.resetZoom,
                           checked: Math.abs(S.view.z - 1) < 1e-3,
                           run: () => zoomTo(1)
                         },
                          {
                            label: "화면에 맞춤",
                            icon: "target-root",
                            key: keys.fit,
                            tip: "화면에 맞춤",
                            run: () => fitView(false)
                          },
  ]
               },
               null,
               {label: "전체 간격 보기", icon: "spacing", toggle: true, checked: S.all, run: () => $("all").click()},
               {
                 label: "미리보기 폭",
                 icon: "viewport",
                 sub: () => [...$("vp").options].map((o) => ({
                                                       label: o.textContent,
                                                       icon: "viewport",
                                                       checked: $("vp").value === o.value,
                                                       run: () => {
                                                         $("vp").value = o.value;
                                                         $("vp").dispatchEvent(new Event("change"));
                                                       }
                                                     }))
               },
               {
                 label: "다른 폭 나란히 보기",
                 icon: "layout-sheet",
                 toggle: true,
                 checked: view.responsive.on(),
                 run: () => view.responsive.toggle()
               },
               {label: "토큰 관리", icon: "token", run: () => view.openTokenView()},
               {
                 label: "투명 격자 배경",
                 icon: "bg-keep",
                 toggle: true,
                 checked: $("canvas").classList.contains("ui-checkerboard"),
                 run: () => view.toggleChecker()
               },
               null,
               {label: "계층 탭", icon: "layers", checked: view.visiblePanels.has("tree"), run: () => showTab("tree")},
               {
                 label: "삽입 탭",
                 icon: "component",
                 checked: view.visiblePanels.has("components"),
                 run: () => showTab("components")
               },
               {
                 label: "스타일 탭",
                 icon: "rules",
                 checked: view.visiblePanels.has("rules"),
                 run: () => showTab("rules")
               },
               {
                 label: "토큰 탭",
                 icon: "token",
                 checked: view.visiblePanels.has("tokens"),
                 run: () => showTab("tokens")
               },
               {label: "CSS 원문 탭", icon: "code", checked: view.visiblePanels.has("css"), run: () => showTab("css")},
               {
                 label: "코멘트 탭",
                 icon: "comment",
                 checked: view.visiblePanels.has("comments"),
                 run: () => showTab("comments")
               },
               {
                 label: "지침 탭",
                 icon: "rules",
                 checked: view.visiblePanels.has("guidelines"),
                 run: () => showTab("guidelines")
               },
               {
                 label: "버전 탭",
                 icon: "history",
                 checked: view.visiblePanels.has("versions"),
                 run: () => showTab("versions")
               },
  ]
    },
    {
      label: "도움말",
      items:
          () => [{label: "가이드", icon: "info", run: startOnboarding}, {label: "단축키", icon: "info", run: showHelp}]
    },
  ];

  return {EDITOR_MENUS};
}
