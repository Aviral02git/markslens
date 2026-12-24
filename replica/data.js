// Synthetic roster for the replica grid. No real student data.

function student(adm, roll, name) {
  return { admNo: adm, rollNo: roll, name: name };
}

export const ROSTERS = {
  "Mathematics|8-B": [
    student("2241", "1", "Faiz Rao"),
    student("2243", "2", "Diya Rao"),
    student("2248", "3", "Aarav Rao"),
    student("2249", "4", "Sneha Sharma"),
    student("2253", "5", "Vihaan Rao"),
    student("2256", "6", "Aditya Desai"),
    student("2258", "7", "Zoya Patel"),
    student("2262", "8", "Mohd. Verma"),
    student("2264", "9", "Aditya Bose"),
    student("2268", "10", "Riya Singh"),
    student("2272", "11", "Aditya Patel"),
    student("2275", "12", "Ritika Mehta"),
    student("2278", "13", "Faiz Joshi"),
    student("2281", "14", "Aarav Iyer"),
    student("2284", "15", "Tanvi Bose")
  ],
  "Mathematics|8-A": [
    student("2290", "1", "Ritika Singh"),
    student("2293", "2", "Ritika Sharma"),
    student("2296", "3", "Kabir Nair"),
    student("2299", "4", "Ananya Iyer"),
    student("2302", "5", "Ishaan Gupta"),
    student("2305", "6", "Priya Reddy"),
    student("2308", "7", "Rohan Joshi"),
    student("2311", "8", "Tanvi Desai"),
    student("2314", "9", "Vihaan Sethi"),
    student("2317", "10", "Meera Rao"),
    student("2320", "11", "Aditya Verma"),
    student("2323", "12", "Kavya Patel")
  ],
  "Mathematics|8-C": [
    student("2401", "1", "Zoya Khan"),
    student("2404", "2", "Arjun Mehta"),
    student("2407", "3", "Nisha Bose"),
    student("2410", "4", "Om Sharma"),
    student("2413", "5", "Sara Iyer"),
    student("2416", "6", "Yash Nair"),
    student("2419", "7", "Riya Gupta"),
    student("2422", "8", "Dev Patel"),
    student("2425", "9", "Ananya Singh"),
    student("2428", "10", "Kabir Rao"),
    student("2431", "11", "Diya Nair"),
    student("2434", "12", "Aarav Bose"),
    student("2437", "13", "Meera Joshi"),
    student("2440", "14", "Faiz Khan"),
    student("2443", "15", "Ishaan Verma")
  ],
  "English|7-A": [
    student("2501", "1", "Aarav Sethi"),
    student("2504", "2", "Ritika Bose"),
    student("2507", "3", "Kabir Iyer"),
    student("2510", "4", "Sneha Rao"),
    student("2513", "5", "Mohd. Faiz"),
    student("2516", "6", "Ananya Desai"),
    student("2519", "7", "Vihaan Patel"),
    student("2522", "8", "Zoya Mehta"),
    student("2525", "9", "Rohan Singh"),
    student("2528", "10", "Priya Nair"),
    student("2531", "11", "Dev Gupta"),
    student("2534", "12", "Tanvi Joshi")
  ],
  "English|7-B": [
    student("2540", "1", "Sara Verma"),
    student("2543", "2", "Arjun Rao"),
    student("2546", "3", "Nisha Patel"),
    student("2549", "4", "Om Iyer"),
    student("2552", "5", "Kavya Bose"),
    student("2555", "6", "Yash Sharma"),
    student("2558", "7", "Meera Khan"),
    student("2561", "8", "Aditya Nair"),
    student("2564", "9", "Diya Gupta"),
    student("2567", "10", "Faiz Sethi"),
    student("2570", "11", "Riya Mehta"),
    student("2573", "12", "Kabir Desai"),
    student("2576", "13", "Ananya Rao")
  ],
  "Science|9-A": [
    student("2601", "1", "Ishaan Rao"),
    student("2604", "2", "Priya Bose"),
    student("2607", "3", "Aarav Nair"),
    student("2610", "4", "Zoya Sharma"),
    student("2613", "5", "Dev Khan"),
    student("2616", "6", "Sneha Iyer"),
    student("2619", "7", "Rohan Mehta"),
    student("2622", "8", "Tanvi Patel"),
    student("2625", "9", "Mohd. Rao"),
    student("2628", "10", "Kavya Singh"),
    student("2631", "11", "Vihaan Joshi")
  ],
  "Science|9-B": [
    student("2640", "1", "Ritika Nair"),
    student("2643", "2", "Arjun Bose"),
    student("2646", "3", "Diya Patel"),
    student("2649", "4", "Om Mehta"),
    student("2652", "5", "Sara Khan"),
    student("2655", "6", "Yash Rao"),
    student("2658", "7", "Nisha Iyer"),
    student("2661", "8", "Kabir Sharma"),
    student("2664", "9", "Ananya Verma"),
    student("2667", "10", "Faiz Desai"),
    student("2670", "11", "Meera Singh"),
    student("2673", "12", "Aditya Bose")
  ],
  "Mathematics|10-A": [
    student("2701", "1", "Aarav Mehta"),
    student("2704", "2", "Ritika Iyer"),
    student("2707", "3", "Kabir Patel"),
    student("2710", "4", "Sneha Rao"),
    student("2713", "5", "Dev Sharma"),
    student("2716", "6", "Ananya Bose"),
    student("2719", "7", "Vihaan Khan"),
    student("2722", "8", "Zoya Nair"),
    student("2725", "9", "Rohan Gupta"),
    student("2728", "10", "Priya Desai"),
    student("2731", "11", "Mohd. Iyer"),
    student("2734", "12", "Tanvi Mehta"),
    student("2737", "13", "Sara Joshi")
  ]
};

// Marks already in the ERP, so the demo can show an already-filled cell.
export const EXISTING = {
  "Mathematics|8-B|procedural_ability": { "2241": 4, "2243": 3 },
  "Mathematics|8-A|conceptual_understanding": { "2290": 5 }
};
