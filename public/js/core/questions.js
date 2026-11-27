/* Nội dung trò chơi. Sửa câu hỏi / đáp án tại đây, không cần đụng code khác.
 *  q   : câu hỏi hàng ngang
 *  a   : đáp án (có dấu, có thể có khoảng trắng) - hiển thị trên ô chữ
 *  k   : vị trí (đếm từ 1, bỏ khoảng trắng) của chữ cái thuộc từ khóa hàng dọc
 *  alt : các cách viết khác vẫn tính là đúng (so sánh không dấu, bỏ khoảng trắng)
 */
(function (root) {
  const GAME_DATA = {
    title: 'Ô chữ hành trình',
    keyword: 'VẠN DẶM ĐÓN TẾT',
    durationMs: 60000,   // thời gian mỗi câu hàng ngang
    graceMs: 1500,       // độ trễ mạng cho phép sau khi hết giờ
    // Điểm: trả lời đúng được số giây còn lại trên đồng hồ (tối đa 60, tối thiểu 0). Trả lời sai: 0.
    questions: [
      { q: 'Sau khi hoàn tất việc xuất vé, hành khách nhận được chứng từ điện tử nào chứa thông tin hành trình và chuyến bay?', a: 'VÉ ĐIỆN TỬ', k: 1, alt: ['ETICKET', 'VE MAY BAY DIEN TU'] },
      { q: 'Dịch vụ cho phép hành khách đủ điều kiện chuyển từ hạng ghế thấp lên hạng ghế cao hơn được gọi là gì?', a: 'NÂNG HẠNG', k: 6, alt: ['NANG HANG GHE', 'UPGRADE'] },
      { q: 'Thiết bị hỗ trợ trẻ sơ sinh nằm ngủ trên máy bay, có thể bố trí tại hàng ghế vách ngăn tùy tình trạng chỗ, gọi là gì?', a: 'NÔI EM BÉ', k: 1, alt: ['NOI CHO EM BE', 'NOI TRE EM', 'BASSINET'] },
      { q: 'Trên máy bay của Vietnam Airlines, nữ tiếp viên thường mặc đồng phục là trang phục gì?', a: 'ÁO DÀI', k: 3, alt: [] },
      { q: 'Đơn vị tích lũy trong chương trình Lotusmiles mà hội viên có thể sử dụng để đổi thưởng hoặc nâng hạng là gì?', a: 'DẶM', k: 2, alt: ['DAM THUONG'] },
      { q: 'Hạng ghế có khoảng cách giữa hai hàng ghế lên tới 107 cm và độ ngả lưng tới 18° là hạng nào?', a: 'PREMIUM ECONOMY', k: 4, alt: ['PHO THONG DAC BIET'] },
      { q: 'Nếu không ăn được hạt thực vật, khách hàng có thể yêu cầu sử dụng dịch vụ gì?', a: 'SUẤT ĂN ĐẶC BIỆT', k: 7, alt: [] },
      { q: 'Sản phẩm cho phép hành khách sử dụng trọn một hàng ghế phổ thông liền kề như một không gian nghỉ ngơi riêng được gọi là gì?', a: 'SKY SOFA', k: 5, alt: [] },
      { q: 'Hạng dịch vụ nào của Vietnam Airlines có 2 kiện hành lý ký gửi, mỗi kiện 32 kg?', a: 'THƯƠNG GIA', k: 5, alt: ['HANG THUONG GIA', 'BUSINESS'] },
      { q: 'Dịch vụ mua thêm trước chuyến bay để có thêm cân/kiện được gọi là gì?', a: 'HÀNH LÝ TRẢ TRƯỚC', k: 7, alt: [] },
      { q: 'Trên máy bay, thường có tạp chí gì được cung cấp tại chỗ ngồi cho hành khách?', a: 'HERITAGE', k: 8, alt: ['TAP CHI HERITAGE'] },
      { q: 'Chuyến bay HAN-AMS hoặc ngược lại có thời gian bay khoảng bao nhiêu tiếng?', a: 'MƯỜI MỘT', k: 7, alt: ['11', '11 TIENG', 'MUOI MOT TIENG'] }
    ]
  };
  root.GAME_DATA = GAME_DATA;
  if (typeof module !== 'undefined' && module.exports) module.exports = GAME_DATA;
})(typeof window !== 'undefined' ? window : globalThis);
