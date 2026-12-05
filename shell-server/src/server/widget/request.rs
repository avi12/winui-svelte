//! A widget request line: tab-separated fields, each escaped, since a widget's
//! data and state are any text.

/// `verb` and the escaped `fields`.
pub(super) fn line(verb: &str, fields: &[&str]) -> String {
    let mut line = String::from(verb);
    for field in fields {
        line.push('\t');
        for character in field.chars() {
            match character {
                '\\' => line.push_str(r"\\"),
                '\t' => line.push_str(r"\t"),
                '\r' => line.push_str(r"\r"),
                '\n' => line.push_str(r"\n"),
                other => line.push(other),
            }
        }
    }
    line
}

/// The name of a `WidgetSize` value.
pub(super) fn size_name(size: i32) -> Option<&'static str> {
    ["small", "medium", "large"]
        .get(usize::try_from(size).ok()?)
        .copied()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escapes_every_field() {
        assert_eq!(
            line("action", &["a\\b", "c\td", "e\r\nf", ""]),
            "action\ta\\\\b\tc\\td\te\\r\\nf\t"
        );
    }

    #[test]
    fn names_the_three_sizes() {
        assert_eq!(size_name(0), Some("small"));
        assert_eq!(size_name(2), Some("large"));
        assert_eq!(size_name(3), None);
        assert_eq!(size_name(-1), None);
    }
}
