/**
 * Dữ liệu bài tập Tiếng Anh Khối 11 - Chủ đề: THE GENERATION GAP
 * Giáo viên: Thầy Lực
 * Phần 1: 10 câu Gerund (V-ing) - Rewrite từ Dễ đến Khó
 * Phần 2: 10 câu Modal Verbs - Rewrite từ Dễ đến Khó (có gợi ý phía sau)
 */

window.APP_DATA = {
  meta: {
    title: "The Generation Gap — Grammar Lab 11",
    subtitle: "Bài tập trực tiếp Tiếng Anh Khối 11 • Gerunds & Modal Verbs",
    teacherName: "Thầy Lực",
    unitTag: "English 11 • Unit 2 & Grammar Focus",
    pointsPerQuestion: 0.5
  },

  grammarSummaries: {
    gerund: [
      {
        title: "1. Động từ + V-ing",
        formula: "enjoy / suggest / dislike / stop / avoid / finish / mind + V-ing",
        example: "My grandmother enjoys listening to folk songs."
      },
      {
        title: "2. Danh động từ làm chủ ngữ",
        formula: "It is + adj + to V  →  V-ing + is + adj",
        example: "Respecting different opinions is very important."
      },
      {
        title: "3. Cấu trúc cố định với V-ing",
        formula: "spend + time + V-ing  |  prefer V1-ing to V2-ing  |  have difficulty (in) + V-ing",
        example: "Teenagers prefer texting to making phone calls."
      },
      {
        title: "4. Giới từ + V-ing & Bị động V-ing",
        formula: "look forward to + V-ing  |  apologize to sb for + V-ing  |  dislike + being + V3/ed",
        example: "Teens dislike being criticized in front of friends."
      }
    ],
    modal: [
      {
        title: "1. Lời khuyên (Advice)",
        formula: "should / shouldn't / ought (not) to / had better (not) + V(nguyên thể)",
        example: "Parents should listen patiently to their children."
      },
      {
        title: "2. Bắt buộc & Cấm đoán",
        formula: "must / have to (phải)  ≠  mustn't (cấm, không được phép)",
        example: "You mustn't stay out past 10 p.m."
      },
      {
        title: "3. Không cần thiết",
        formula: "don't/doesn't have to + V  =  needn't + V(không 'to')",
        example: "You needn't buy expensive gifts."
      },
      {
        title: "4. Suy đoán & Quá khứ (Nâng cao)",
        formula: "must + V (chắc hẳn ở hiện tại)  |  shouldn't have + V3/ed (đáng lẽ không nên làm)",
        example: "Hoa shouldn't have shouted at her mother."
      }
    ]
  },

  questions: [
    // =========================================================================
    // PHẦN 1: 10 CÂU GERUND (Dạng Rewrite từ Dễ đến Khó)
    // =========================================================================
    {
      id: "g1",
      part: "gerund",
      number: 1,
      level: "easy",
      levelLabel: "Dễ",
      original: "My grandmother likes to listen to traditional folk songs on the radio.",
      starter: "My grandmother enjoys",
      hintAfter: null,
      formulaHint: "Công thức: like to V → enjoy + V-ing (thích làm gì).",
      modelAnswer: "My grandmother enjoys listening to traditional folk songs on the radio.",
      acceptedAnswers: [
        "My grandmother enjoys listening to traditional folk songs on the radio."
      ],
      explanation: "Động từ 'enjoy' luôn đi kèm danh động từ (V-ing), không dùng 'to V'. Do đó 'likes to listen' được viết lại thành 'enjoys listening'.",
      commonTraps: [
        { pattern: /enjoys\s+to\s+listen/i, tip: "Chú ý: Sau 'enjoy' phải dùng V-ing (listening), không dùng 'to V' nhé!" }
      ]
    },
    {
      id: "g2",
      part: "gerund",
      number: 2,
      level: "easy",
      levelLabel: "Dễ",
      original: "It is very important to respect different opinions in an extended family.",
      starter: "Respecting",
      hintAfter: null,
      formulaHint: "Công thức: It is + adj + to V → V-ing + ... + is + adj (Danh động từ làm chủ ngữ).",
      modelAnswer: "Respecting different opinions in an extended family is very important.",
      acceptedAnswers: [
        "Respecting different opinions in an extended family is very important."
      ],
      explanation: "Danh động từ 'Respecting different opinions in an extended family' đóng vai trò chủ ngữ số ít nên động từ to-be theo sau chia là 'is'.",
      commonTraps: [
        { pattern: /\bare\s+very\s+important/i, tip: "Chú ý: Cụm danh động từ làm chủ ngữ luôn được coi là ngôi thứ 3 số ít → dùng 'is', không dùng 'are'!" }
      ]
    },
    {
      id: "g3",
      part: "gerund",
      number: 3,
      level: "easy",
      levelLabel: "Dễ",
      original: "\"Why don't we have dinner together without using smartphones?\" my mom said.",
      starter: "My mom suggested",
      hintAfter: null,
      formulaHint: "Công thức: Why don't we + V? → S + suggested + V-ing (đề nghị cùng làm gì).",
      modelAnswer: "My mom suggested having dinner together without using smartphones.",
      acceptedAnswers: [
        "My mom suggested having dinner together without using smartphones."
      ],
      explanation: "Câu đề nghị 'Why don't we + V?' khi chuyển sang câu tường thuật dùng cấu trúc 'suggest + V-ing' (suggested having).",
      commonTraps: [
        { pattern: /suggested\s+to\s+have/i, tip: "Chú ý: Sau 'suggest' dùng V-ing (having), không dùng 'to have'!" }
      ]
    },
    {
      id: "g4",
      part: "gerund",
      number: 4,
      level: "medium",
      levelLabel: "Trung bình",
      original: "It takes my teenage brother two hours to play online games every evening.",
      starter: "My teenage brother spends",
      hintAfter: null,
      formulaHint: "Công thức: It takes + O + time + to V → S + spend(s) + time + V-ing.",
      modelAnswer: "My teenage brother spends two hours playing online games every evening.",
      acceptedAnswers: [
        "My teenage brother spends two hours playing online games every evening.",
        "My teenage brother spends two hours every evening playing online games."
      ],
      explanation: "Cấu trúc 'spend + khoảng thời gian + V-ing' tương đương với 'It takes + ai đó + khoảng thời gian + to V'. Đổi 'to play' thành 'playing'.",
      commonTraps: [
        { pattern: /spends\s+two\s+hours\s+to\s+play/i, tip: "Chú ý: Sau 'spend + thời gian' phải dùng V-ing (playing), không dùng 'to play'!" }
      ]
    },
    {
      id: "g5",
      part: "gerund",
      number: 5,
      level: "medium",
      levelLabel: "Trung bình",
      original: "Lan can't wait to show her grandparents how to make a video call.",
      starter: "Lan is looking forward to",
      hintAfter: null,
      formulaHint: "Công thức: can't wait to V → be looking forward to + V-ing (mong chờ làm gì).",
      modelAnswer: "Lan is looking forward to showing her grandparents how to make a video call.",
      acceptedAnswers: [
        "Lan is looking forward to showing her grandparents how to make a video call."
      ],
      explanation: "Trong cụm 'look forward to', từ 'to' là giới từ nên động từ theo sau bắt buộc chia ở dạng V-ing ('showing'), rất hay bị nhầm thành 'show'.",
      commonTraps: [
        { pattern: /looking\s+forward\s+to\s+show\b/i, tip: "Bẫy kinh điển lớp 11! 'to' trong 'look forward to' là giới từ nên phải dùng 'showing', không dùng 'show'!" }
      ]
    },
    {
      id: "g6",
      part: "gerund",
      number: 6,
      level: "medium",
      levelLabel: "Trung bình",
      original: "My dad used to complain about my hairstyle, but he doesn't do it anymore.",
      starter: "My dad has stopped",
      hintAfter: null,
      formulaHint: "Công thức: used to V, but doesn't anymore → stop + V-ing (dừng hẳn một thói quen).",
      modelAnswer: "My dad has stopped complaining about my hairstyle.",
      acceptedAnswers: [
        "My dad has stopped complaining about my hairstyle."
      ],
      explanation: "'stop + V-ing' mang nghĩa từ bỏ / chấm dứt hẳn việc đang làm (khác với 'stop + to V' là dừng lại để làm việc khác). Bỏ phần 'used to' và 'but he doesn't do it anymore'.",
      commonTraps: [
        { pattern: /stopped\s+to\s+complain/i, tip: "Chú ý phân biệt: 'stop + V-ing' (dừng hẳn việc gì) ≠ 'stop + to V' (dừng lại để làm việc khác)!" }
      ]
    },
    {
      id: "g7",
      part: "gerund",
      number: 7,
      level: "medium",
      levelLabel: "Trung bình",
      original: "Most teenagers would rather text their friends than make phone calls.",
      starter: "Most teenagers prefer",
      hintAfter: null,
      formulaHint: "Công thức: would rather + V1 + than + V2 → prefer + V1-ing + to + V2-ing.",
      modelAnswer: "Most teenagers prefer texting their friends to making phone calls.",
      acceptedAnswers: [
        "Most teenagers prefer texting their friends to making phone calls."
      ],
      explanation: "Cấu trúc 'prefer + V1-ing + to + V2-ing' diễn tả thích làm việc 1 hơn việc 2. Lưu ý dùng giới từ 'to' (không dùng 'than') và cả hai động từ đều thêm -ing.",
      commonTraps: [
        { pattern: /prefer\s+texting.*\bthan\b/i, tip: "Chú ý: 'prefer V-ing TO V-ing', không dùng 'than' nhé!" },
        { pattern: /to\s+make\s+phone\s+calls/i, tip: "Chú ý: Sau giới từ 'to' trong 'prefer... to...' động từ thứ 2 cũng phải là V-ing ('making')!" }
      ]
    },
    {
      id: "g8",
      part: "gerund",
      number: 8,
      level: "hard",
      levelLabel: "Khó",
      original: "\"I'm sorry I argued with you about my career choice, Dad,\" Nam said.",
      starter: "Nam apologized to his dad for",
      hintAfter: null,
      formulaHint: "Công thức: apologize to sb for + V-ing / having V3 (lưu ý đổi đại từ 'you' → 'him', 'my' → 'his').",
      modelAnswer: "Nam apologized to his dad for arguing with him about his career choice.",
      acceptedAnswers: [
        "Nam apologized to his dad for arguing with him about his career choice.",
        "Nam apologized to his dad for having argued with him about his career choice.",
        "Nam apologised to his dad for arguing with him about his career choice.",
        "Nam apologised to his dad for having argued with him about his career choice."
      ],
      explanation: "Cấu trúc tường thuật lời xin lỗi: 'apologize to sb for + V-ing' (hoặc 'having + V3/ed' để nhấn mạnh hành động đã xảy ra trước đó). Nhớ lùi/đổi ngôi: 'you' → 'him', 'my' → 'his'.",
      commonTraps: [
        { pattern: /with\s+you|about\s+my/i, tip: "Chú ý câu tường thuật: phải đổi đại từ 'you' → 'him' và 'my' → 'his'!" },
        { pattern: /for\s+argued\b/i, tip: "Sau giới từ 'for' phải dùng V-ing ('arguing' hoặc 'having argued'), không dùng V2 'argued'!" }
      ]
    },
    {
      id: "g9",
      part: "gerund",
      number: 9,
      level: "hard",
      levelLabel: "Khó",
      original: "Older generations often find it difficult to adapt to rapidly changing technology.",
      starter: "Older generations often have difficulty",
      hintAfter: null,
      formulaHint: "Công thức: find it difficult to V → have difficulty (in) + V-ing (gặp khó khăn khi làm gì).",
      modelAnswer: "Older generations often have difficulty adapting to rapidly changing technology.",
      acceptedAnswers: [
        "Older generations often have difficulty adapting to rapidly changing technology.",
        "Older generations often have difficulty in adapting to rapidly changing technology."
      ],
      explanation: "Cụm từ 'have difficulty (in) + V-ing' đồng nghĩa với 'find it difficult to V'. Có thể giữ hoặc lược bỏ giới từ 'in' trước 'adapting'.",
      commonTraps: [
        { pattern: /difficulty\s+to\s+adapt/i, tip: "Chú ý: Sau 'have difficulty (in)' phải dùng V-ing ('adapting'), không dùng 'to adapt'!" }
      ]
    },
    {
      id: "g10",
      part: "gerund",
      number: 10,
      level: "hard",
      levelLabel: "Khó",
      original: "Most teenagers don't like it when their parents criticize them in front of their friends.",
      starter: "Most teenagers dislike",
      hintAfter: null,
      formulaHint: "Công thức bị động của Gerund: dislike + being + V3/ed + (by O) (không thích bị ai làm gì).",
      modelAnswer: "Most teenagers dislike being criticized by their parents in front of their friends.",
      acceptedAnswers: [
        "Most teenagers dislike being criticized by their parents in front of their friends.",
        "Most teenagers dislike being criticized in front of their friends by their parents.",
        "Most teenagers dislike being criticised by their parents in front of their friends.",
        "Most teenagers dislike being criticised in front of their friends by their parents."
      ],
      explanation: "Đây là dạng Danh động từ bị động (Passive Gerund): 'being + V3/ed'. Thanh thiếu niên không thích việc 'bị phê bình bởi bố mẹ' → 'dislike being criticized by their parents'.",
      commonTraps: [
        { pattern: /dislike\s+criticizing/i, tip: "Chú ý nghĩa bị động! Thanh thiếu niên không thích 'bị' bố mẹ phê bình → dùng Passive Gerund: 'being criticized'!" },
        { pattern: /dislike\s+to\s+be/i, tip: "Sau 'dislike' luôn dùng V-ing → dạng bị động là 'being criticized', không dùng 'to be criticized'!" }
      ]
    },

    // =========================================================================
    // PHẦN 2: 10 CÂU MODAL VERBS (Dạng Rewrite từ Dễ đến Khó, có gợi ý phía sau)
    // =========================================================================
    {
      id: "m1",
      part: "modal",
      number: 1,
      level: "easy",
      levelLabel: "Dễ",
      original: "It is a good idea for parents to listen patiently to their children.",
      starter: null,
      hintAfter: "should",
      formulaHint: "Công thức: It is a good idea for sb to V → S + should + V(nguyên thể).",
      modelAnswer: "Parents should listen patiently to their children.",
      acceptedAnswers: [
        "Parents should listen patiently to their children."
      ],
      explanation: "'It is a good idea for sb to V' diễn tả lời khuyên, được viết lại ngắn gọn bằng động từ khuyết thiếu 'should + V(nguyên thể không to)'.",
      commonTraps: [
        { pattern: /should\s+to\s+listen/i, tip: "Chú ý: Sau 'should' là động từ nguyên thể KHÔNG 'to' (should listen)!" }
      ]
    },
    {
      id: "m2",
      part: "modal",
      number: 2,
      level: "easy",
      levelLabel: "Dễ",
      original: "It is necessary for teenagers to respect their grandparents.",
      starter: null,
      hintAfter: "must",
      formulaHint: "Công thức: It is necessary for sb to V → S + must + V(nguyên thể).",
      modelAnswer: "Teenagers must respect their grandparents.",
      acceptedAnswers: [
        "Teenagers must respect their grandparents."
      ],
      explanation: "'It is necessary for sb to V' diễn tả sự cần thiết/bổn phận quan trọng, viết lại bằng 'must + V(nguyên thể)'.",
      commonTraps: [
        { pattern: /must\s+to\s+respect/i, tip: "Chú ý: Sau 'must' dùng động từ nguyên thể KHÔNG 'to' (must respect)!" }
      ]
    },
    {
      id: "m3",
      part: "modal",
      number: 3,
      level: "easy",
      levelLabel: "Dễ",
      original: "You are not allowed to stay out past 10 p.m. on weekdays.",
      starter: null,
      hintAfter: "mustn't",
      formulaHint: "Công thức: S + be not allowed to V → S + mustn't + V(nguyên thể) (cấm đoán).",
      modelAnswer: "You mustn't stay out past 10 p.m. on weekdays.",
      acceptedAnswers: [
        "You mustn't stay out past 10 p.m. on weekdays.",
        "You must not stay out past 10 p.m. on weekdays.",
        "You mustn't stay out past 10 pm on weekdays.",
        "You must not stay out past 10 pm on weekdays.",
        "You mustn't stay out past 10pm on weekdays.",
        "You must not stay out past 10pm on weekdays."
      ],
      explanation: "'be not allowed to V' (không được phép làm gì) tương đương với động từ khuyết thiếu chỉ sự cấm đoán 'mustn't + V(nguyên thể)'.",
      commonTraps: [
        { pattern: /mustn't\s+to\s+stay|must\s+not\s+to\s+stay/i, tip: "Sau 'mustn't' không dùng 'to' → 'mustn't stay'!" }
      ]
    },
    {
      id: "m4",
      part: "modal",
      number: 4,
      level: "medium",
      levelLabel: "Trung bình",
      original: "It is not necessary for children to follow their parents' exact career paths.",
      starter: null,
      hintAfter: "don't have to",
      formulaHint: "Công thức: It is not necessary for sb to V → S + don't/doesn't have to + V (không cần phải).",
      modelAnswer: "Children don't have to follow their parents' exact career paths.",
      acceptedAnswers: [
        "Children don't have to follow their parents' exact career paths.",
        "Children do not have to follow their parents' exact career paths."
      ],
      explanation: "'don't have to + V' mang nghĩa 'không cần thiết phải làm gì' (khác hoàn toàn với 'mustn't' là cấm đoán). Đây là trọng tâm Unit 2 Tiếng Anh 11.",
      commonTraps: [
        { pattern: /doesn't\s+have\s+to/i, tip: "Chú ý chủ ngữ 'Children' là danh từ số nhiều → dùng 'don't have to', không dùng 'doesn't'!" }
      ]
    },
    {
      id: "m5",
      part: "modal",
      number: 5,
      level: "medium",
      levelLabel: "Trung bình",
      original: "I advise parents not to compare their children with other kids.",
      starter: null,
      hintAfter: "ought",
      formulaHint: "Công thức: advise sb not to V → S + ought not to + V(nguyên thể).",
      modelAnswer: "Parents ought not to compare their children with other kids.",
      acceptedAnswers: [
        "Parents ought not to compare their children with other kids.",
        "Parents oughtn't to compare their children with other kids."
      ],
      explanation: "Dạng phủ định của 'ought to' là 'ought not to' (hoặc 'oughtn't to') + V(nguyên thể), mang nghĩa 'không nên làm gì', tương đương 'shouldn't'.",
      commonTraps: [
        { pattern: /ought\s+to\s+not/i, tip: "Chú ý trật tự từ: phủ định là 'ought NOT to V' (hoặc 'oughtn't to V'), không đặt 'not' sau 'to'!" },
        { pattern: /ought\s+not\s+compare/i, tip: "Đừng quên giới từ 'to' sau 'ought not': 'ought not to compare'!" }
      ]
    },
    {
      id: "m6",
      part: "modal",
      number: 6,
      level: "medium",
      levelLabel: "Trung bình",
      original: "My sister is required to do the household chores before using her phone.",
      starter: null,
      hintAfter: "have to",
      formulaHint: "Công thức: S + be required to V → S + have/has to + V (chú ý chia theo chủ ngữ số ít!).",
      modelAnswer: "My sister has to do the household chores before using her phone.",
      acceptedAnswers: [
        "My sister has to do the household chores before using her phone."
      ],
      explanation: "'be required to V' diễn tả nghĩa vụ bắt buộc từ bên ngoài → dùng 'have to'. Vì chủ ngữ 'My sister' là ngôi thứ 3 số ít ở hiện tại nên phải chia thành 'has to'.",
      commonTraps: [
        { pattern: /My\s+sister\s+have\s+to/i, tip: "Bẫy chia động từ! Chủ ngữ 'My sister' là số ít nên 'have to' phải chia thành 'has to'!" }
      ]
    },
    {
      id: "m7",
      part: "modal",
      number: 7,
      level: "medium",
      levelLabel: "Trung bình",
      original: "You don't need to buy expensive gifts to make your grandparents happy.",
      starter: null,
      hintAfter: "needn't",
      formulaHint: "Công thức: don't need to V → needn't + V(nguyên thể KHÔNG 'to').",
      modelAnswer: "You needn't buy expensive gifts to make your grandparents happy.",
      acceptedAnswers: [
        "You needn't buy expensive gifts to make your grandparents happy.",
        "You need not buy expensive gifts to make your grandparents happy."
      ],
      explanation: "Khi đóng vai trò động từ khuyết thiếu, 'needn't' đi trực tiếp với động từ nguyên thể KHÔNG có 'to' ('needn't buy'), khác với động từ thường 'don't need to buy'.",
      commonTraps: [
        { pattern: /needn't\s+to\s+buy|need\s+not\s+to\s+buy/i, tip: "Bẫy kinh điển! 'needn't' là modal verb nên KHÔNG có 'to' theo sau → 'needn't buy'!" }
      ]
    },
    {
      id: "m8",
      part: "modal",
      number: 8,
      level: "hard",
      levelLabel: "Khó",
      original: "It would be better for Minh not to argue with his father right now.",
      starter: null,
      hintAfter: "had better",
      formulaHint: "Công thức: It would be better for sb not to V → S + had better not + V(nguyên thể).",
      modelAnswer: "Minh had better not argue with his father right now.",
      acceptedAnswers: [
        "Minh had better not argue with his father right now.",
        "Minh'd better not argue with his father right now."
      ],
      explanation: "'had better (not) + V(nguyên thể)' diễn tả lời khuyên mạnh mẽ cho tình huống cụ thể (tốt hơn hết là không nên). Phủ định đặt 'not' ngay sau 'better' và không có 'to'.",
      commonTraps: [
        { pattern: /hadn't\s+better/i, tip: "Chú ý: Phủ định của 'had better' là 'had better NOT + V', không dùng 'hadn't better'!" },
        { pattern: /(?:had|'d)\s+better\s+not\s+to\s+argue/i, tip: "Sau 'had better not' là động từ nguyên thể KHÔNG 'to' → 'had better not argue'!" }
      ]
    },
    {
      id: "m9",
      part: "modal",
      number: 9,
      level: "hard",
      levelLabel: "Khó",
      original: "I am sure that living in a three-generation family is full of interesting experiences.",
      starter: null,
      hintAfter: "must",
      formulaHint: "Công thức suy đoán hiện tại: I am sure that S + be/V → S + must + be/V(nguyên thể).",
      modelAnswer: "Living in a three-generation family must be full of interesting experiences.",
      acceptedAnswers: [
        "Living in a three-generation family must be full of interesting experiences.",
        "Living in a three generation family must be full of interesting experiences."
      ],
      explanation: "'must + V(nguyên thể)' còn dùng để suy đoán logic có độ chắc chắn cao ở hiện tại ('chắc hẳn là...'), thay cho 'I am sure that...'. Lưu ý đưa 'is' về nguyên thể là 'be'.",
      commonTraps: [
        { pattern: /must\s+is\b/i, tip: "Sau 'must' động từ 'is' phải đưa về nguyên thể là 'be' → 'must be'!" }
      ]
    },
    {
      id: "m10",
      part: "modal",
      number: 10,
      level: "hard",
      levelLabel: "Khó",
      original: "It was wrong of Hoa to shout at her mother during the family discussion.",
      starter: null,
      hintAfter: "shouldn't",
      formulaHint: "Công thức quá khứ nâng cao: It was wrong of sb to V → S + shouldn't have + V3/ed.",
      modelAnswer: "Hoa shouldn't have shouted at her mother during the family discussion.",
      acceptedAnswers: [
        "Hoa shouldn't have shouted at her mother during the family discussion.",
        "Hoa should not have shouted at her mother during the family discussion."
      ],
      explanation: "'shouldn't have + V3/ed' diễn tả sự chê trách hoặc hối tiếc về một việc đáng lẽ không nên làm trong quá khứ (nhưng thực tế đã xảy ra rồi — dựa vào 'It was wrong').",
      commonTraps: [
        { pattern: /shouldn't\s+shout\b|should\s+not\s+shout\b/i, tip: "Chú ý thì QUÁ KHỨ ('It was wrong')! Đáng lẽ không nên làm trong quá khứ phải dùng 'shouldn't have + V3/ed' (shouldn't have shouted)!" },
        { pattern: /shouldn't\s+have\s+shout\b/i, tip: "Sau 'shouldn't have' động từ phải chia ở dạng phân từ 2 (V3/ed): 'shouted'!" }
      ]
    }
  ],

  handsomeOptions: [
    {
      id: "opt-1000",
      emoji: "😍",
      label: "Quá đẹp trai luôn thầy ơi! (1000/10)",
      reply: "Chuẩn không cần chỉnh! +100 điểm tinh tế và gu thẩm mỹ đỉnh cao cho học sinh khối 11! 💖"
    },
    {
      id: "opt-idol",
      emoji: "🤩",
      label: "Đẹp trai nhất trường, dạy Tiếng Anh siêu cuốn!",
      reply: "Nghe mát lòng mát dạ quá trời! Thầy Lực đọc xong chắc cười tươi cả tuần luôn đó! ✨"
    },
    {
      id: "opt-cool",
      emoji: "😎",
      label: "Đẹp trai chuẩn phong độ, đề cũng rất hay!",
      reply: "Vừa khen thầy vừa chăm học, đúng chuẩn học sinh thanh lịch khối 11! 🏆"
    },
    {
      id: "opt-tease",
      emoji: "🤭",
      label: "Cũng bình thường thôi ạ...",
      isPlayfulDodge: true,
      dodgeMessages: [
        "Ê khoan đã em ơi! Nghĩ kỹ lại trước khi bấm nha 😂",
        "Hệ thống phát hiện đáp án sai sự thật! Thử lại nào 🧐"
      ],
      reply: "Học sinh dũng cảm nhất khối 11 đã xuất hiện! Thầy Lực xin phép ghi nhận sự thật thà này bằng một nụ cười hiền từ 😜"
    }
  ],

  difficultyRatings: [
    { id: "easy", emoji: "😎", label: "Dễ ợt, làm vèo xong!" },
    { id: "balanced", emoji: "👍", label: "Vừa sức, ôn đúng trọng tâm" },
    { id: "challenging", emoji: "🔥", label: "Mấy câu Khó hack não phết!" }
  ]
};
