window.MOCK={
 "opening": 1915765,
 "firstNegativeDay": "2026-12-28",
 "lowest": {
  "date": "2027-02-28",
  "balance": -1309235
 },
 "months": [
  {
   "month": "2026-12",
   "income": 0,
   "expense": -1455000,
   "variable": -600000,
   "net": -2055000,
   "closing": -139235
  },
  {
   "month": "2027-01",
   "income": 3000000,
   "expense": -3060000,
   "variable": -600000,
   "net": -660000,
   "closing": -799235
  },
  {
   "month": "2027-02",
   "income": 3000000,
   "expense": -2910000,
   "variable": -600000,
   "net": -510000,
   "closing": -1309235
  },
  {
   "month": "2027-03",
   "income": 3000000,
   "expense": -1635000,
   "variable": -193540,
   "net": 1171460,
   "closing": -137775
  }
 ],
 "overdue": [
  {
   "itemId": "spor",
   "name": "Spor salonu",
   "kind": "expense",
   "amount": -45000,
   "nominal": "2026-12-03",
   "date": "2026-12-03",
   "overdue": true
  },
  {
   "itemId": "spor",
   "name": "Spor salonu",
   "kind": "expense",
   "amount": -45000,
   "nominal": "2026-12-07",
   "date": "2026-12-07",
   "overdue": true
  },
  {
   "itemId": "spor",
   "name": "Spor salonu",
   "kind": "expense",
   "amount": -45000,
   "nominal": "2026-12-10",
   "date": "2026-12-10",
   "overdue": true
  }
 ],
 "nextIncome": {
  "itemId": "maas",
  "name": "Maaş",
  "kind": "income",
  "amount": 3000000,
  "nominal": "2027-01-01",
  "date": "2027-01-01",
  "overdue": false
 },
 "spendable": 0,
 "items": [
  {
   "id": "kart-ekstresi",
   "name": "Kredi kartı ekstresi",
   "kind": "expense",
   "amount": 800000,
   "category": "Kart",
   "rule": {
    "freq": "monthly",
    "start": "2026-01-20",
    "weekend": "after"
   }
  },
  {
   "id": "kira",
   "name": "Kira",
   "kind": "expense",
   "amount": 1500000,
   "category": "Ev",
   "rule": {
    "freq": "monthly",
    "start": "2026-01-05",
    "monthDays": [
     5
    ],
    "exceptions": [
     {
      "date": "2027-01-05",
      "amount": 1650000
     }
    ]
   }
  },
  {
   "id": "maas",
   "name": "Maaş",
   "kind": "income",
   "amount": 3000000,
   "category": "Maaş",
   "rule": {
    "freq": "monthly",
    "start": "2026-01-01",
    "weekend": "before",
    "monthDays": [
     1
    ]
   }
  },
  {
   "id": "spor",
   "name": "Spor salonu",
   "kind": "expense",
   "amount": 45000,
   "category": "Sağlık",
   "rule": {
    "freq": "weekly",
    "start": "2026-01-01",
    "weekdays": [
     1,
     4
    ]
   }
  },
  {
   "id": "telefon-taksit",
   "name": "Telefon taksidi",
   "kind": "expense",
   "amount": 250000,
   "category": "Elektronik",
   "rule": {
    "freq": "monthly",
    "start": "2026-10-20",
    "count": 6
   }
  }
 ],
 "days": [
  {
   "date": "2026-12-11",
   "closing": 1752194,
   "events": [
    [
     "Spor salonu",
     -45000
    ],
    [
     "Spor salonu",
     -45000
    ],
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2026-12-12",
   "closing": 1723623,
   "events": []
  },
  {
   "date": "2026-12-13",
   "closing": 1695052,
   "events": []
  },
  {
   "date": "2026-12-14",
   "closing": 1621481,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2026-12-15",
   "closing": 1592910,
   "events": []
  },
  {
   "date": "2026-12-16",
   "closing": 1564339,
   "events": []
  },
  {
   "date": "2026-12-17",
   "closing": 1490768,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2026-12-18",
   "closing": 1462197,
   "events": []
  },
  {
   "date": "2026-12-19",
   "closing": 1433626,
   "events": []
  },
  {
   "date": "2026-12-20",
   "closing": 1155055,
   "events": [
    [
     "Telefon taksidi",
     -250000
    ]
   ]
  },
  {
   "date": "2026-12-21",
   "closing": 281484,
   "events": [
    [
     "Spor salonu",
     -45000
    ],
    [
     "Kredi kartı ekstresi",
     -800000
    ]
   ]
  },
  {
   "date": "2026-12-22",
   "closing": 252913,
   "events": []
  },
  {
   "date": "2026-12-23",
   "closing": 224342,
   "events": []
  },
  {
   "date": "2026-12-24",
   "closing": 150771,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2026-12-25",
   "closing": 122200,
   "events": []
  },
  {
   "date": "2026-12-26",
   "closing": 93629,
   "events": []
  },
  {
   "date": "2026-12-27",
   "closing": 65058,
   "events": []
  },
  {
   "date": "2026-12-28",
   "closing": -8513,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2026-12-29",
   "closing": -37084,
   "events": []
  },
  {
   "date": "2026-12-30",
   "closing": -65655,
   "events": []
  },
  {
   "date": "2026-12-31",
   "closing": -139235,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-01-01",
   "closing": 2841411,
   "events": [
    [
     "Maaş",
     3000000
    ]
   ]
  },
  {
   "date": "2027-01-02",
   "closing": 2822057,
   "events": []
  },
  {
   "date": "2027-01-03",
   "closing": 2802703,
   "events": []
  },
  {
   "date": "2027-01-04",
   "closing": 2738349,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-01-05",
   "closing": 1068995,
   "events": [
    [
     "Kira",
     -1650000
    ]
   ]
  },
  {
   "date": "2027-01-06",
   "closing": 1049641,
   "events": []
  },
  {
   "date": "2027-01-07",
   "closing": 985287,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-01-08",
   "closing": 965933,
   "events": []
  },
  {
   "date": "2027-01-09",
   "closing": 946579,
   "events": []
  },
  {
   "date": "2027-01-10",
   "closing": 927225,
   "events": []
  },
  {
   "date": "2027-01-11",
   "closing": 862871,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-01-12",
   "closing": 843517,
   "events": []
  },
  {
   "date": "2027-01-13",
   "closing": 824163,
   "events": []
  },
  {
   "date": "2027-01-14",
   "closing": 759809,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-01-15",
   "closing": 740455,
   "events": []
  },
  {
   "date": "2027-01-16",
   "closing": 721101,
   "events": []
  },
  {
   "date": "2027-01-17",
   "closing": 701747,
   "events": []
  },
  {
   "date": "2027-01-18",
   "closing": 637393,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-01-19",
   "closing": 618039,
   "events": []
  },
  {
   "date": "2027-01-20",
   "closing": -451315,
   "events": [
    [
     "Telefon taksidi",
     -250000
    ],
    [
     "Kredi kartı ekstresi",
     -800000
    ]
   ]
  },
  {
   "date": "2027-01-21",
   "closing": -515669,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-01-22",
   "closing": -535023,
   "events": []
  },
  {
   "date": "2027-01-23",
   "closing": -554377,
   "events": []
  },
  {
   "date": "2027-01-24",
   "closing": -573731,
   "events": []
  },
  {
   "date": "2027-01-25",
   "closing": -638085,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-01-26",
   "closing": -657439,
   "events": []
  },
  {
   "date": "2027-01-27",
   "closing": -676793,
   "events": []
  },
  {
   "date": "2027-01-28",
   "closing": -741147,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-01-29",
   "closing": -760501,
   "events": []
  },
  {
   "date": "2027-01-30",
   "closing": -779855,
   "events": []
  },
  {
   "date": "2027-01-31",
   "closing": -799235,
   "events": []
  },
  {
   "date": "2027-02-01",
   "closing": 2134337,
   "events": [
    [
     "Maaş",
     3000000
    ],
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-02-02",
   "closing": 2112909,
   "events": []
  },
  {
   "date": "2027-02-03",
   "closing": 2091481,
   "events": []
  },
  {
   "date": "2027-02-04",
   "closing": 2025053,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-02-05",
   "closing": 503625,
   "events": [
    [
     "Kira",
     -1500000
    ]
   ]
  },
  {
   "date": "2027-02-06",
   "closing": 482197,
   "events": []
  },
  {
   "date": "2027-02-07",
   "closing": 460769,
   "events": []
  },
  {
   "date": "2027-02-08",
   "closing": 394341,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-02-09",
   "closing": 372913,
   "events": []
  },
  {
   "date": "2027-02-10",
   "closing": 351485,
   "events": []
  },
  {
   "date": "2027-02-11",
   "closing": 285057,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-02-12",
   "closing": 263629,
   "events": []
  },
  {
   "date": "2027-02-13",
   "closing": 242201,
   "events": []
  },
  {
   "date": "2027-02-14",
   "closing": 220773,
   "events": []
  },
  {
   "date": "2027-02-15",
   "closing": 154345,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-02-16",
   "closing": 132917,
   "events": []
  },
  {
   "date": "2027-02-17",
   "closing": 111489,
   "events": []
  },
  {
   "date": "2027-02-18",
   "closing": 45061,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-02-19",
   "closing": 23633,
   "events": []
  },
  {
   "date": "2027-02-20",
   "closing": -247795,
   "events": [
    [
     "Telefon taksidi",
     -250000
    ]
   ]
  },
  {
   "date": "2027-02-21",
   "closing": -269223,
   "events": []
  },
  {
   "date": "2027-02-22",
   "closing": -1135651,
   "events": [
    [
     "Spor salonu",
     -45000
    ],
    [
     "Kredi kartı ekstresi",
     -800000
    ]
   ]
  },
  {
   "date": "2027-02-23",
   "closing": -1157079,
   "events": []
  },
  {
   "date": "2027-02-24",
   "closing": -1178507,
   "events": []
  },
  {
   "date": "2027-02-25",
   "closing": -1244935,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-02-26",
   "closing": -1266363,
   "events": []
  },
  {
   "date": "2027-02-27",
   "closing": -1287791,
   "events": []
  },
  {
   "date": "2027-02-28",
   "closing": -1309235,
   "events": []
  },
  {
   "date": "2027-03-01",
   "closing": 1626411,
   "events": [
    [
     "Maaş",
     3000000
    ],
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-03-02",
   "closing": 1607057,
   "events": []
  },
  {
   "date": "2027-03-03",
   "closing": 1587703,
   "events": []
  },
  {
   "date": "2027-03-04",
   "closing": 1523349,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-03-05",
   "closing": 3995,
   "events": [
    [
     "Kira",
     -1500000
    ]
   ]
  },
  {
   "date": "2027-03-06",
   "closing": -15359,
   "events": []
  },
  {
   "date": "2027-03-07",
   "closing": -34713,
   "events": []
  },
  {
   "date": "2027-03-08",
   "closing": -99067,
   "events": [
    [
     "Spor salonu",
     -45000
    ]
   ]
  },
  {
   "date": "2027-03-09",
   "closing": -118421,
   "events": []
  },
  {
   "date": "2027-03-10",
   "closing": -137775,
   "events": []
  }
 ]
};
