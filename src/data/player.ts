/** بيانات ثابتة للخطوة 1. تصير محسوبة من المباريات في الخطوتين 7 و8. */
export const player = {
  points: 700,
  ratedGames: 4,
  skills: [
    { name: 'حماية القطع', percent: 60, level: 'متوسط' },
    { name: 'رؤية التهديد', percent: 50, level: 'متوسط' },
    { name: 'خطة الوسط', percent: 25, level: 'ضعيف' },
  ],
  goal: {
    text: 'هدفك الحين: 8 من كل 10 نقلات جيدة في وسط المباراة، 3 مباريات',
    progressLabel: 'مباراة واحدة من ثلاث',
    done: 1,
    total: 3,
  },
};
